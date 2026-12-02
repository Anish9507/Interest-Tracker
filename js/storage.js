(function (global) {
  'use strict';

  var DB_NAME = 'LedgerInterestDB';
  var DB_VERSION = 1;
  var STORE_NAME = 'ledger';
  var STATE_KEY = 'app_state_v1';
  var LS_FALLBACK_KEY = 'ledger_state_v1';
  var THEME_KEY = 'ledger_theme_v1';

  function makeId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function defaultState() {
    return {
      version: 1,
      lent: [],
      borrowed: []
    };
  }

  function normalizeClient(item) {
    if (!item || typeof item !== 'object') return null;
    var F = global.LedgerFormat;
    var rawDate = String(item.dateGiven || '');
    return {
      id: String(item.id || makeId('lent')),
      name: String(item.name || 'Unnamed Client'),
      phone: String(item.phone || ''),
      amount: Math.max(0, Number(item.amount) || 0),
      rate: Math.max(0, Number(item.rate) || 0),
      dateGiven: F.parseISODate(rawDate) ? rawDate : F.todayISO(),
      tenure: Math.max(1, parseInt(item.tenure, 10) || 1),
      waitDays: Math.max(0, parseInt(item.waitDays, 10) || 0),
      extraPerDay: Math.max(0, Number(item.extraPerDay) || 0),
      securityDesc: String(item.securityDesc || ''),
      photos: Array.isArray(item.photos)
        ? item.photos.filter(function (p) {
            return p && typeof p.dataUrl === 'string' && p.dataUrl.indexOf('data:image/') === 0;
          }).map(function (p) {
            return {
              id: String(p.id || makeId('img')),
              dataUrl: p.dataUrl,
              name: String(p.name || 'Security photo')
            };
          })
        : [],
      notes: String(item.notes || ''),
      closed: Boolean(item.closed),
      interestPayments: Array.isArray(item.interestPayments) ? item.interestPayments : [],
      principalPayments: Array.isArray(item.principalPayments) ? item.principalPayments : [],
      createdAt: item.createdAt || new Date().toISOString()
    };
  }

  function normalizeLoan(item) {
    if (!item || typeof item !== 'object') return null;
    var F = global.LedgerFormat;
    var rawDate = String(item.dateTaken || '');
    return {
      id: String(item.id || makeId('borr')),
      lenderName: String(item.lenderName || 'Unnamed Lender'),
      amount: Math.max(0, Number(item.amount) || 0),
      rate: Math.max(0, Number(item.rate) || 0),
      dateTaken: F.parseISODate(rawDate) ? rawDate : F.todayISO(),
      tenure: Math.max(1, parseInt(item.tenure, 10) || 1),
      notes: String(item.notes || ''),
      closed: Boolean(item.closed),
      interestPayments: Array.isArray(item.interestPayments) ? item.interestPayments : [],
      principalPayments: Array.isArray(item.principalPayments) ? item.principalPayments : [],
      createdAt: item.createdAt || new Date().toISOString()
    };
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return defaultState();
    var lent = Array.isArray(raw.lent) ? raw.lent.map(normalizeClient).filter(Boolean) : [];
    var borrowed = Array.isArray(raw.borrowed) ? raw.borrowed.map(normalizeLoan).filter(Boolean) : [];
    return {
      version: 1,
      lent: lent,
      borrowed: borrowed
    };
  }

  function openDB() {
    return new Promise(function (resolve, reject) {
      if (!global.indexedDB) {
        reject(new Error('IndexedDB not supported'));
        return;
      }
      var req = global.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function (event) {
        var db = event.target.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = function (event) {
        resolve(event.target.result);
      };
      req.onerror = function () {
        reject(req.error || new Error('Failed to open IndexedDB'));
      };
    });
  }

  function loadState() {
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, 'readonly');
          var store = tx.objectStore(STORE_NAME);
          var req = store.get(STATE_KEY);
          req.onsuccess = function () {
            if (req.result) {
              resolve(normalizeState(req.result));
            } else {
              // Check localStorage fallback in case data was stored there previously
              try {
                var lsRaw = global.localStorage.getItem(LS_FALLBACK_KEY);
                if (lsRaw) {
                  resolve(normalizeState(JSON.parse(lsRaw)));
                  return;
                }
              } catch (e) {}
              resolve(defaultState());
            }
          };
          req.onerror = function () {
            reject(req.error);
          };
        });
      })
      .catch(function () {
        try {
          var lsRaw = global.localStorage.getItem(LS_FALLBACK_KEY);
          if (lsRaw) return normalizeState(JSON.parse(lsRaw));
        } catch (e) {}
        return defaultState();
      });
  }

  function saveState(state) {
    var clean = normalizeState(state);
    return openDB()
      .then(function (db) {
        return new Promise(function (resolve, reject) {
          var tx = db.transaction(STORE_NAME, 'readwrite');
          var store = tx.objectStore(STORE_NAME);
          store.put(clean, STATE_KEY);
          tx.oncomplete = function () {
            resolve(true);
          };
          tx.onerror = function () {
            reject(tx.error);
          };
        });
      })
      .catch(function () {
        try {
          global.localStorage.setItem(LS_FALLBACK_KEY, JSON.stringify(clean));
          return true;
        } catch (e) {
          return false;
        }
      });
  }

  function getTheme() {
    try {
      return global.localStorage.getItem(THEME_KEY) ||
        (global.matchMedia && global.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
    } catch (e) {
      return 'light';
    }
  }

  function setTheme(theme) {
    var next = theme === 'dark' ? 'dark' : 'light';
    global.document.documentElement.setAttribute('data-theme', next);
    try {
      global.localStorage.setItem(THEME_KEY, next);
    } catch (e) {}
    return next;
  }

  /**
   * Resize a user-selected image file client-side using Canvas to keep browser storage light.
   */
  function resizeImageFile(file, maxDim, quality) {
    var limit = maxDim || 900;
    var q = quality || 0.72;

    return new Promise(function (resolve, reject) {
      var reader = new FileReader();
      reader.onerror = function () {
        reject(new Error('Could not read file'));
      };
      reader.onload = function (ev) {
        var img = new Image();
        img.onerror = function () {
          reject(new Error('Invalid image file'));
        };
        img.onload = function () {
          var width = img.naturalWidth || img.width;
          var height = img.naturalHeight || img.height;

          if (width > height && width > limit) {
            height = Math.round((height * limit) / width);
            width = limit;
          } else if (height >= width && height > limit) {
            width = Math.round((width * limit) / height);
            height = limit;
          }

          var canvas = global.document.createElement('canvas');
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

          var dataUrl = canvas.toDataURL('image/jpeg', q);
          resolve({
            id: makeId('img'),
            dataUrl: dataUrl,
            name: file.name || 'photo.jpg'
          });
        };
        img.src = ev.target.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function createSampleState() {
    var F = global.LedgerFormat;
    var today = F.todayISO();

    // Build realistic dates relative to today so every status badge can be seen
    var oneMonthAgoPlus3 = F.addDaysISO(F.addMonthsAnchor(today, -1), 3); // due in 3 days
    var oneMonthAgoMinus2 = F.addDaysISO(F.addMonthsAnchor(today, -1), -2); // 2 days past due (waiting period if wait=5)
    var oneMonthAgoMinus9 = F.addDaysISO(F.addMonthsAnchor(today, -1), -9); // 9 days past due (overdue 4d if wait=5)
    var fifteenDaysAgo = F.addDaysISO(today, -15); // active (due in ~15 days)
    var fourMonthsAgo = F.addMonthsAnchor(today, -4);

    return {
      version: 1,
      lent: [
        {
          id: makeId('lent'),
          name: 'Ramesh Verma',
          phone: '9876543210',
          amount: 150000,
          rate: 2,
          dateGiven: oneMonthAgoMinus9,
          tenure: 12,
          waitDays: 5,
          extraPerDay: 250,
          securityDesc: 'Post-dated cheque #440118 (HDFC) + Signed pronote',
          photos: [],
          notes: 'Prefers WhatsApp statement before payment.',
          closed: false,
          interestPayments: [],
          principalPayments: [],
          createdAt: new Date().toISOString()
        },
        {
          id: makeId('lent'),
          name: 'Kiran Deshmukh',
          phone: '9820112233',
          amount: 80000,
          rate: 2.5,
          dateGiven: oneMonthAgoMinus2,
          tenure: 6,
          waitDays: 5,
          extraPerDay: 150,
          securityDesc: 'Gold bangle (18g)',
          photos: [],
          notes: 'Usually pays via UPI by day 3 of grace window.',
          closed: false,
          interestPayments: [],
          principalPayments: [],
          createdAt: new Date().toISOString()
        },
        {
          id: makeId('lent'),
          name: 'Anil Kapoor',
          phone: '9811223344',
          amount: 200000,
          rate: 1.5,
          dateGiven: F.addMonthsAnchor(oneMonthAgoPlus3, -2),
          tenure: 10,
          waitDays: 3,
          extraPerDay: 200,
          securityDesc: 'Two-wheeler RC & spare key',
          photos: [],
          notes: 'Paid 2 months on time. Paid ₹50,000 principal early.',
          closed: false,
          interestPayments: [
            {
              id: makeId('ip'),
              monthIndex: 1,
              dueDate: F.addMonthsAnchor(oneMonthAgoPlus3, -1),
              paidDate: F.addMonthsAnchor(oneMonthAgoPlus3, -1),
              interestAmount: 3000,
              extraCharge: 0,
              totalPaid: 3000,
              note: 'UPI'
            },
            {
              id: makeId('ip'),
              monthIndex: 2,
              dueDate: oneMonthAgoPlus3,
              paidDate: oneMonthAgoPlus3,
              interestAmount: 3000,
              extraCharge: 0,
              totalPaid: 3000,
              note: 'Cash'
            }
          ],
          principalPayments: [
            {
              id: makeId('pp'),
              date: oneMonthAgoPlus3,
              amount: 50000,
              note: 'Partial principal return'
            }
          ],
          createdAt: new Date().toISOString()
        },
        {
          id: makeId('lent'),
          name: 'Meena Sharma',
          phone: '9765432109',
          amount: 50000,
          rate: 2,
          dateGiven: fifteenDaysAgo,
          tenure: 6,
          waitDays: 5,
          extraPerDay: 100,
          securityDesc: 'No physical security',
          photos: [],
          notes: '',
          closed: false,
          interestPayments: [],
          principalPayments: [],
          createdAt: new Date().toISOString()
        },
        {
          id: makeId('lent'),
          name: 'Vikram Joshi',
          phone: '9900112233',
          amount: 60000,
          rate: 2,
          dateGiven: fourMonthsAgo,
          tenure: 3,
          waitDays: 3,
          extraPerDay: 100,
          securityDesc: 'Settled & returned',
          photos: [],
          notes: 'Full principal settled on completion.',
          closed: true,
          interestPayments: [
            { id: makeId('ip'), monthIndex: 1, dueDate: F.addMonthsAnchor(fourMonthsAgo, 1), paidDate: F.addMonthsAnchor(fourMonthsAgo, 1), interestAmount: 1200, extraCharge: 0, totalPaid: 1200, note: '' },
            { id: makeId('ip'), monthIndex: 2, dueDate: F.addMonthsAnchor(fourMonthsAgo, 2), paidDate: F.addMonthsAnchor(fourMonthsAgo, 2), interestAmount: 1200, extraCharge: 0, totalPaid: 1200, note: '' },
            { id: makeId('ip'), monthIndex: 3, dueDate: F.addMonthsAnchor(fourMonthsAgo, 3), paidDate: F.addMonthsAnchor(fourMonthsAgo, 3), interestAmount: 1200, extraCharge: 200, totalPaid: 1400, note: '2 days late extra included' }
          ],
          principalPayments: [
            { id: makeId('pp'), date: F.addMonthsAnchor(fourMonthsAgo, 3), amount: 60000, note: 'Final settlement' }
          ],
          createdAt: new Date().toISOString()
        }
      ],
      borrowed: [
        {
          id: makeId('borr'),
          lenderName: 'Suresh Agarwal',
          amount: 100000,
          rate: 1.5,
          dateTaken: F.addMonthsAnchor(oneMonthAgoPlus3, -1),
          tenure: 12,
          notes: 'Monthly transfer on 1st.',
          closed: false,
          interestPayments: [
            {
              id: makeId('bp'),
              monthIndex: 1,
              dueDate: oneMonthAgoPlus3,
              paidDate: oneMonthAgoPlus3,
              interestAmount: 1500,
              note: 'Bank transfer'
            }
          ],
          principalPayments: [],
          createdAt: new Date().toISOString()
        },
        {
          id: makeId('borr'),
          lenderName: 'Prakash Finance',
          amount: 75000,
          rate: 1.8,
          dateTaken: fifteenDaysAgo,
          tenure: 6,
          notes: 'Working capital float.',
          closed: false,
          interestPayments: [],
          principalPayments: [],
          createdAt: new Date().toISOString()
        }
      ]
    };
  }

  global.LedgerStorage = {
    makeId: makeId,
    defaultState: defaultState,
    normalizeState: normalizeState,
    loadState: loadState,
    saveState: saveState,
    getTheme: getTheme,
    setTheme: setTheme,
    resizeImageFile: resizeImageFile,
    createSampleState: createSampleState
  };
})(window);
