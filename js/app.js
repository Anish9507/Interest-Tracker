(function (global) {
  'use strict';

  var F = global.LedgerFormat;
  var C = global.LedgerCalc;
  var S = global.LedgerStorage;

  var appState = S.defaultState();
  var ui = {
    tab: 'overview',
    lentSearch: '',
    lentFilter: 'all',
    borrowedSearch: '',
    borrowedFilter: 'all',
    draftPhotos: [],
    confirmAction: null
  };

  var mainEl = document.getElementById('main-content');
  var modalBackdrop = document.getElementById('modal-backdrop');
  var modalDialog = document.getElementById('modal-dialog');
  var lightboxEl = document.getElementById('lightbox');
  var lightboxImg = document.getElementById('lightbox-img');
  var toastRegion = document.getElementById('toast-region');

  /* ---------------- Utilities ---------------- */

  function toast(message) {
    var el = document.createElement('div');
    el.className = 'toast';
    el.textContent = message;
    toastRegion.appendChild(el);
    setTimeout(function () {
      if (el.parentNode) el.parentNode.removeChild(el);
    }, 2600);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).catch(function () {
        return fallbackCopy(text);
      });
    }
    return fallbackCopy(text);
  }

  function fallbackCopy(text) {
    return new Promise(function (resolve, reject) {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('Copy failed'));
      } catch (err) {
        reject(err);
      }
    });
  }

  function commitState() {
    updateNavCounts();
    return S.saveState(appState);
  }

  function updateThemeUI() {
    var theme = S.getTheme();
    document.documentElement.setAttribute('data-theme', theme);
    var label = document.querySelector('#btn-theme-desktop .theme-label');
    if (label) {
      label.textContent = theme === 'dark' ? 'Light Mode' : 'Dark Mode';
    }
  }

  function toggleTheme() {
    var current = S.getTheme();
    S.setTheme(current === 'dark' ? 'light' : 'dark');
    updateThemeUI();
  }

  function updateNavCounts() {
    var lentActive = appState.lent.filter(function (c) {
      return !C.computeLentMetrics(c).isClosed;
    }).length;
    var borrowedActive = appState.borrowed.filter(function (l) {
      return !C.computeBorrowedMetrics(l).isClosed;
    }).length;

    var lentBadge = document.getElementById('nav-count-lent');
    var borrowedBadge = document.getElementById('nav-count-borrowed');
    if (lentBadge) lentBadge.textContent = String(lentActive);
    if (borrowedBadge) borrowedBadge.textContent = String(borrowedActive);
  }

  function setTab(tab) {
    ui.tab = tab;
    var navButtons = document.querySelectorAll('[data-tab]');
    for (var i = 0; i < navButtons.length; i++) {
      var btn = navButtons[i];
      if (btn.getAttribute('data-tab') === tab) {
        btn.classList.add('is-active');
      } else {
        btn.classList.remove('is-active');
      }
    }
    render();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function findLent(id) {
    for (var i = 0; i < appState.lent.length; i++) {
      if (appState.lent[i].id === id) return appState.lent[i];
    }
    return null;
  }

  function findBorrowed(id) {
    for (var i = 0; i < appState.borrowed.length; i++) {
      if (appState.borrowed[i].id === id) return appState.borrowed[i];
    }
    return null;
  }

  /* ---------------- Modal Helpers ---------------- */

  function openModal(html) {
    modalDialog.innerHTML = html;
    modalBackdrop.hidden = false;
    document.body.style.overflow = 'hidden';
  }

  function closeModal() {
    modalBackdrop.hidden = true;
    modalDialog.innerHTML = '';
    ui.draftPhotos = [];
    ui.confirmAction = null;
    document.body.style.overflow = '';
  }

  function openLightbox(src) {
    lightboxImg.src = src;
    lightboxEl.hidden = false;
  }

  function closeLightbox() {
    lightboxEl.hidden = true;
    lightboxImg.src = '';
  }

  /* ---------------- Render Views ---------------- */

  function render() {
    updateNavCounts();
    if (ui.tab === 'overview') renderOverview();
    else if (ui.tab === 'lent') renderLent();
    else if (ui.tab === 'borrowed') renderBorrowed();
  }

  function renderOverview() {
    var today = F.todayISO();
    var ov = C.computeOverview(appState, today);
    var netClass = ov.netMonthly > 0 ? 'text-positive' : (ov.netMonthly < 0 ? 'text-danger' : '');
    var netPrefix = ov.netMonthly > 0 ? '+' : '';

    var lentReminders = ov.reminders.filter(function (r) { return r.kind === 'lent'; });
    var borrowedReminders = ov.reminders.filter(function (r) { return r.kind === 'borrowed'; });

    function renderReminderRows(list) {
      return list.map(function (r) {
        var isLent = r.kind === 'lent';
        var calUrl = C.buildGoogleCalendarURL(r, today);
        var subText = 'Month ' + r.metrics.nextMonthIndex + ' of ' + r.metrics.tenure + ' · Due ' + F.formatDateShort(r.nextDueDate) + ' · Principal ' + F.formatINR(r.metrics.outstandingPrincipal);
        if (isLent && r.metrics.accruedExtra > 0) {
          subText += ' · Includes ' + F.formatINR(r.metrics.accruedExtra) + ' daily extra';
        }
        return (
          '<div class="reminder-row">' +
            '<div class="reminder-main">' +
              '<div class="reminder-top">' +
                '<span class="reminder-name">' + F.escapeHTML(r.name) + '</span>' +
                '<span class="badge ' + r.metrics.badgeClass + '">' + F.escapeHTML(r.metrics.statusLabel) + '</span>' +
              '</div>' +
              '<div class="reminder-sub">' + F.escapeHTML(subText) + '</div>' +
            '</div>' +
            '<div class="reminder-actions">' +
              '<span class="reminder-amount num">' + F.formatINR(r.dueNow) + '</span>' +
              '<button type="button" class="btn btn-primary btn-sm" data-action="mark-paid" data-kind="' + r.kind + '" data-id="' + F.escapeHTML(r.id) + '">Mark paid</button>' +
              '<a class="btn btn-sm" href="' + F.escapeHTML(calUrl) + '" target="_blank" rel="noopener noreferrer">Add reminder</a>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    var remindersHTML = '';
    if (ov.reminders.length === 0) {
      remindersHTML =
        '<div class="empty-state">' +
          '<p class="empty-title">No upcoming or overdue payments</p>' +
          '<p class="empty-text">Payments due within 7 days or overdue from I Lent and I Borrowed appear here separately.</p>' +
        '</div>';
    } else {
      remindersHTML = '<div class="card"><div class="reminder-list">';
      if (lentReminders.length > 0) {
        remindersHTML += '<div class="reminder-group-header">To Collect · I Lent (' + lentReminders.length + ')</div>';
        remindersHTML += renderReminderRows(lentReminders);
      }
      if (borrowedReminders.length > 0) {
        remindersHTML += '<div class="reminder-group-header">To Pay · I Borrowed (' + borrowedReminders.length + ')</div>';
        remindersHTML += renderReminderRows(borrowedReminders);
      }
      remindersHTML += '</div></div>';
    }

    var emptyHint = '';
    if (appState.lent.length === 0 && appState.borrowed.length === 0) {
      emptyHint =
        '<div class="section-block">' +
          '<div class="empty-state">' +
            '<p class="empty-title">Your ledger is empty</p>' +
            '<p class="empty-text">Start by adding a client you lent money to, a loan you borrowed, or load sample entries to explore all calculations.</p>' +
            '<div class="page-actions">' +
              '<button type="button" class="btn btn-primary" data-action="new-lent">+ Add Client</button>' +
              '<button type="button" class="btn" data-action="new-borrowed">+ Add Loan</button>' +
              '<button type="button" class="btn" data-action="load-sample">Load sample data</button>' +
            '</div>' +
          '</div>' +
        '</div>';
    }

    mainEl.innerHTML =
      '<div class="view-animate">' +
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">Overview</h1>' +
          '<p class="page-subtitle">As of ' + F.formatDateShort(today) + '</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<button type="button" class="btn btn-primary" data-action="new-lent">+ Add Client</button>' +
          '<button type="button" class="btn" data-action="new-borrowed">+ Add Loan</button>' +
        '</div>' +
      '</div>' +

      emptyHint +

      '<section class="section-block">' +
        '<div class="section-header"><h2 class="section-label">Lending</h2></div>' +
        '<div class="kpi-grid kpi-grid-5">' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Principal outside</span>' +
            '<span class="kpi-value num">' + F.formatINR(ov.lentPrincipalOutside) + '</span>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Monthly interest coming in</span>' +
            '<span class="kpi-value num text-positive">' + F.formatINR(ov.lentMonthlyInterest) + '</span>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Profit earned so far</span>' +
            '<span class="kpi-value num">' + F.formatINR(ov.profitEarnedSoFar) + '</span>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Expected total profit</span>' +
            '<span class="kpi-value num">' + F.formatINR(ov.expectedTotalProfit) + '</span>' +
          '</div>' +
          '<div class="kpi-card is-wide">' +
            '<span class="kpi-label">Overdue clients</span>' +
            '<span class="kpi-value num ' + (ov.overdueClientsCount > 0 ? 'text-danger' : '') + '">' + ov.overdueClientsCount + '</span>' +
            (ov.waitingClientsCount > 0 ? '<span class="kpi-meta">' + ov.waitingClientsCount + ' in waiting period</span>' : '') +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section-block">' +
        '<div class="section-header"><h2 class="section-label">Borrowing &amp; Net Cashflow</h2></div>' +
        '<div class="kpi-grid kpi-grid-4">' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Principal still owe</span>' +
            '<span class="kpi-value num">' + F.formatINR(ov.borrowedPrincipalOwed) + '</span>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Monthly interest I pay</span>' +
            '<span class="kpi-value num">' + F.formatINR(ov.borrowedMonthlyInterest) + '</span>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Interest paid so far</span>' +
            '<span class="kpi-value num">' + F.formatINR(ov.interestPaidSoFar) + '</span>' +
          '</div>' +
          '<div class="kpi-card">' +
            '<span class="kpi-label">Net monthly (received − paid)</span>' +
            '<span class="kpi-value num ' + netClass + '">' + netPrefix + F.formatINR(ov.netMonthly) + '</span>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="section-block">' +
        '<div class="section-header">' +
          '<h2 class="section-label">Reminders · Due within 7 days or overdue</h2>' +
          '<span class="kpi-meta num">' + ov.reminders.length + ' item' + (ov.reminders.length === 1 ? '' : 's') + '</span>' +
        '</div>' +
        remindersHTML +
      '</section></div>';
  }

  function buildLentListHTML() {
    var today = F.todayISO();
    var q = ui.lentSearch.trim().toLowerCase();

    var items = appState.lent.map(function (client) {
      return {
        client: client,
        m: C.computeLentMetrics(client, today)
      };
    });

    items.sort(function (a, b) {
      if (a.m.isClosed !== b.m.isClosed) return a.m.isClosed ? 1 : -1;
      if (a.m.daysUntilDue !== b.m.daysUntilDue) return a.m.daysUntilDue - b.m.daysUntilDue;
      return a.client.name.localeCompare(b.client.name);
    });

    var filtered = items.filter(function (entry) {
      if (ui.lentFilter !== 'all' && entry.m.statusKey !== ui.lentFilter) return false;
      if (!q) return true;
      var hay = (entry.client.name + ' ' + entry.client.phone + ' ' + entry.client.securityDesc + ' ' + entry.client.notes).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    if (filtered.length === 0) {
      return (
        '<div class="empty-state">' +
          '<p class="empty-title">' + (appState.lent.length === 0 ? 'No lending clients yet' : 'No matching clients') + '</p>' +
          '<p class="empty-text">' + (appState.lent.length === 0 ? 'Add a client to track principal, monthly interest, grace periods, daily late fees, security photos, and invoices.' : 'Try clearing the search or choosing another status filter.') + '</p>' +
          (appState.lent.length === 0 ? '<button type="button" class="btn btn-primary" data-action="new-lent">+ Add Client</button>' : '') +
        '</div>'
      );
    }

    var listHTML = '<div class="records-grid">';
    for (var i = 0; i < filtered.length; i++) {
      var c = filtered[i].client;
      var m = filtered[i].m;
      var photoCount = (c.photos || []).length;

      listHTML +=
        '<article class="record-card">' +
          '<div class="record-head">' +
            '<div>' +
              '<h3 class="record-title">' + F.escapeHTML(c.name) + '</h3>' +
              '<div class="record-meta">' +
                (c.phone ? F.escapeHTML(c.phone) + ' · ' : '') +
                m.rate + '% / mo · ' + m.monthsPaid + '/' + m.tenure + ' mo paid' +
              '</div>' +
            '</div>' +
            '<span class="badge ' + m.badgeClass + '">' + F.escapeHTML(m.statusLabel) + '</span>' +
          '</div>' +

          '<div class="record-metrics">' +
            '<div class="metric-item">' +
              '<span class="metric-label">Outstanding principal</span>' +
              '<span class="metric-value">' + F.formatINR(m.outstandingPrincipal) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Monthly interest</span>' +
              '<span class="metric-value">' + F.formatINR(m.currentMonthlyInterest) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">' + (m.isClosed ? 'Total profit earned' : 'Due now') + '</span>' +
              '<span class="metric-value ' + (m.accruedExtra > 0 ? 'text-danger' : '') + '">' +
                F.formatINR(m.isClosed ? m.profitSoFar : m.dueNow) +
              '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Profit so far</span>' +
              '<span class="metric-value text-positive">' + F.formatINR(m.profitSoFar) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Expected profit</span>' +
              '<span class="metric-value">' + F.formatINR(m.expectedTotalProfit) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Total outstanding</span>' +
              '<span class="metric-value">' + F.formatINR(m.totalOutstanding) + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="schedule-banner">' +
            '<div class="schedule-banner-left">' +
              '<span>Given ' + F.formatDateShort(c.dateGiven) + '</span>' +
            '</div>' +
            '<div class="schedule-banner-left">' +
              (m.isClosed
                ? '<strong>Closed</strong>'
                : (m.isTenureComplete
                    ? '<strong>All ' + m.tenure + ' interest months paid · Settle principal</strong>'
                    : '<span>Month ' + m.nextMonthIndex + '/' + m.tenure + ' due</span> <strong>' + F.formatDateShort(m.nextDueDate) + '</strong>')) +
            '</div>' +
          '</div>' +

          '<div class="record-subinfo">' +
            (m.accruedExtra > 0 ? '<div class="text-danger num">Daily extra accrued: ' + F.formatINR(m.accruedExtra) + ' (' + m.lateDays + 'd after ' + m.waitDays + 'd grace)</div>' : '') +
            (c.securityDesc || photoCount > 0
              ? '<div>Security: ' + F.escapeHTML(c.securityDesc || 'Attached') + (photoCount > 0 ? ' · ' + photoCount + ' photo' + (photoCount === 1 ? '' : 's') : '') + '</div>'
              : '') +
          '</div>' +

          '<div class="record-actions">' +
            (m.canMarkMonthPaid
              ? '<button type="button" class="btn btn-primary btn-sm" data-action="mark-paid" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '">Mark month ' + m.nextMonthIndex + ' paid</button>'
              : '') +
            (!m.isClosed
              ? '<button type="button" class="btn ' + (!m.canMarkMonthPaid ? 'btn-primary ' : '') + 'btn-sm" data-action="principal-payment" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '">Pay principal</button>'
              : '') +
            '<button type="button" class="btn btn-sm" data-action="invoice" data-id="' + F.escapeHTML(c.id) + '">Invoice</button>' +
            '<button type="button" class="btn btn-sm" data-action="view-lent" data-id="' + F.escapeHTML(c.id) + '">Details</button>' +
          '</div>' +
        '</article>';
    }
    listHTML += '</div>';
    return listHTML;
  }

  function renderLent() {
    var filterDefs = [
      { key: 'all', label: 'All' },
      { key: 'overdue', label: 'Overdue' },
      { key: 'waiting', label: 'Waiting' },
      { key: 'due', label: 'Due soon' },
      { key: 'active', label: 'Active' },
      { key: 'closed', label: 'Closed' }
    ];

    var pillsHTML = filterDefs.map(function (f) {
      return '<button type="button" class="filter-pill ' + (ui.lentFilter === f.key ? 'is-active' : '') + '" data-lent-filter="' + f.key + '">' + f.label + '</button>';
    }).join('');

    mainEl.innerHTML =
      '<div class="view-animate">' +
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">I Lent</h1>' +
          '<p class="page-subtitle">' + appState.lent.length + ' total client' + (appState.lent.length === 1 ? '' : 's') + '</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<button type="button" class="btn btn-primary" data-action="new-lent">+ Add Client</button>' +
        '</div>' +
      '</div>' +
      '<div class="toolbar">' +
        '<div class="search-wrap">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
          '<input type="search" class="search-input" id="lent-search-input" placeholder="Search name, phone, security..." value="' + F.escapeHTML(ui.lentSearch) + '" />' +
        '</div>' +
        '<div class="filter-pills">' + pillsHTML + '</div>' +
      '</div>' +
      '<div id="lent-records-slot">' + buildLentListHTML() + '</div></div>';
  }

  function buildBorrowedListHTML() {
    var today = F.todayISO();
    var q = ui.borrowedSearch.trim().toLowerCase();

    var items = appState.borrowed.map(function (loan) {
      return {
        loan: loan,
        m: C.computeBorrowedMetrics(loan, today)
      };
    });

    items.sort(function (a, b) {
      if (a.m.isClosed !== b.m.isClosed) return a.m.isClosed ? 1 : -1;
      if (a.m.daysUntilDue !== b.m.daysUntilDue) return a.m.daysUntilDue - b.m.daysUntilDue;
      return a.loan.lenderName.localeCompare(b.loan.lenderName);
    });

    var filtered = items.filter(function (entry) {
      if (ui.borrowedFilter !== 'all' && entry.m.statusKey !== ui.borrowedFilter) return false;
      if (!q) return true;
      var hay = (entry.loan.lenderName + ' ' + entry.loan.notes).toLowerCase();
      return hay.indexOf(q) !== -1;
    });

    if (filtered.length === 0) {
      return (
        '<div class="empty-state">' +
          '<p class="empty-title">' + (appState.borrowed.length === 0 ? 'No borrowed loans yet' : 'No matching loans') + '</p>' +
          '<p class="empty-text">' + (appState.borrowed.length === 0 ? 'Track loans you took, monthly interest to pay, due dates, and principal repayments.' : 'Try clearing the search or choosing another filter.') + '</p>' +
          (appState.borrowed.length === 0 ? '<button type="button" class="btn btn-primary" data-action="new-borrowed">+ Add Loan</button>' : '') +
        '</div>'
      );
    }

    var listHTML = '<div class="records-grid">';
    for (var i = 0; i < filtered.length; i++) {
      var l = filtered[i].loan;
      var m = filtered[i].m;

      listHTML +=
        '<article class="record-card">' +
          '<div class="record-head">' +
            '<div>' +
              '<h3 class="record-title">' + F.escapeHTML(l.lenderName) + '</h3>' +
              '<div class="record-meta">' + m.rate + '% / mo · ' + m.monthsPaid + '/' + m.tenure + ' mo paid</div>' +
            '</div>' +
            '<span class="badge ' + m.badgeClass + '">' + F.escapeHTML(m.statusLabel) + '</span>' +
          '</div>' +

          '<div class="record-metrics">' +
            '<div class="metric-item">' +
              '<span class="metric-label">Outstanding principal</span>' +
              '<span class="metric-value">' + F.formatINR(m.outstandingPrincipal) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Monthly interest</span>' +
              '<span class="metric-value">' + F.formatINR(m.currentMonthlyInterest) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Interest paid so far</span>' +
              '<span class="metric-value">' + F.formatINR(m.interestPaidSoFar) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Total to pay (orig.)</span>' +
              '<span class="metric-value">' + F.formatINR(m.scheduledTotalPay) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Outstanding amount</span>' +
              '<span class="metric-value">' + F.formatINR(m.totalOutstanding) + '</span>' +
            '</div>' +
            '<div class="metric-item">' +
              '<span class="metric-label">Next due</span>' +
              '<span class="metric-value">' + (m.isClosed ? 'Closed' : F.formatDateShort(m.nextDueDate)) + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="schedule-banner">' +
            '<div class="schedule-banner-left">' +
              '<span>Taken ' + F.formatDateShort(l.dateTaken) + '</span>' +
            '</div>' +
            '<div class="schedule-banner-left">' +
              (m.isClosed
                ? '<strong>Closed</strong>'
                : (m.isTenureComplete
                    ? '<strong>All ' + m.tenure + ' interest months paid · Settle principal</strong>'
                    : '<span>Month ' + m.nextMonthIndex + '/' + m.tenure + ' due</span> <strong>' + F.formatDateShort(m.nextDueDate) + '</strong>')) +
            '</div>' +
          '</div>' +

          (l.notes ? '<div class="record-subinfo"><div>' + F.escapeHTML(l.notes) + '</div></div>' : '') +

          '<div class="record-actions">' +
            (m.canMarkMonthPaid
              ? '<button type="button" class="btn btn-primary btn-sm" data-action="mark-paid" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '">Mark month ' + m.nextMonthIndex + ' paid</button>'
              : '') +
            (!m.isClosed
              ? '<button type="button" class="btn ' + (!m.canMarkMonthPaid ? 'btn-primary ' : '') + 'btn-sm" data-action="principal-payment" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '">Pay principal</button>'
              : '') +
            '<button type="button" class="btn btn-sm" data-action="view-borrowed" data-id="' + F.escapeHTML(l.id) + '">Details</button>' +
          '</div>' +
        '</article>';
    }
    listHTML += '</div>';
    return listHTML;
  }

  function renderBorrowed() {
    var filterDefs = [
      { key: 'all', label: 'All' },
      { key: 'overdue', label: 'Overdue' },
      { key: 'due', label: 'Due soon' },
      { key: 'active', label: 'Active' },
      { key: 'closed', label: 'Closed' }
    ];

    var pillsHTML = filterDefs.map(function (f) {
      return '<button type="button" class="filter-pill ' + (ui.borrowedFilter === f.key ? 'is-active' : '') + '" data-borrowed-filter="' + f.key + '">' + f.label + '</button>';
    }).join('');

    mainEl.innerHTML =
      '<div class="view-animate">' +
      '<div class="page-header">' +
        '<div>' +
          '<h1 class="page-title">I Borrowed</h1>' +
          '<p class="page-subtitle">' + appState.borrowed.length + ' total loan' + (appState.borrowed.length === 1 ? '' : 's') + '</p>' +
        '</div>' +
        '<div class="page-actions">' +
          '<button type="button" class="btn btn-primary" data-action="new-borrowed">+ Add Loan</button>' +
        '</div>' +
      '</div>' +
      '<div class="toolbar">' +
        '<div class="search-wrap">' +
          '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>' +
          '<input type="search" class="search-input" id="borrowed-search-input" placeholder="Search lender or notes..." value="' + F.escapeHTML(ui.borrowedSearch) + '" />' +
        '</div>' +
        '<div class="filter-pills">' + pillsHTML + '</div>' +
      '</div>' +
      '<div id="borrowed-records-slot">' + buildBorrowedListHTML() + '</div></div>';
  }

  /* ---------------- Modals: Add / Edit Lent ---------------- */

  function openLentFormModal(clientId) {
    var existing = clientId ? findLent(clientId) : null;
    ui.draftPhotos = existing && Array.isArray(existing.photos)
      ? existing.photos.map(function (p) { return { id: p.id, dataUrl: p.dataUrl, name: p.name }; })
      : [];

    var amount = existing ? existing.amount : '';
    var rate = existing ? existing.rate : '';
    var tenure = existing ? existing.tenure : 12;
    var preview = C.previewFormValues(amount || 0, rate || 0, tenure || 0);

    openModal(
      '<div class="modal-header">' +
        '<h2 class="modal-title" id="modal-title">' + (existing ? 'Edit Client' : 'Add Lending Client') + '</h2>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<form id="lent-form" data-edit-id="' + F.escapeHTML(existing ? existing.id : '') + '">' +
        '<div class="modal-body">' +
          '<div class="form-grid form-grid-2">' +
            '<div class="field">' +
              '<label for="f-name">Client name *</label>' +
              '<input id="f-name" name="name" type="text" required placeholder="e.g. Ramesh Verma" value="' + F.escapeHTML(existing ? existing.name : '') + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-phone">Phone number</label>' +
              '<input id="f-phone" name="phone" type="tel" placeholder="e.g. 9876543210" value="' + F.escapeHTML(existing ? existing.phone : '') + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-amount">Amount lent (₹) *</label>' +
              '<input id="f-amount" name="amount" type="number" min="1" step="any" required placeholder="100000" value="' + F.escapeHTML(amount) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-rate">Interest % per month *</label>' +
              '<input id="f-rate" name="rate" type="number" min="0" step="0.01" required placeholder="2" value="' + F.escapeHTML(rate) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-date">Date given *</label>' +
              '<input id="f-date" name="dateGiven" type="date" required value="' + F.escapeHTML(existing ? existing.dateGiven : F.todayISO()) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-tenure">Tenure (months) *</label>' +
              '<input id="f-tenure" name="tenure" type="number" min="1" step="1" required value="' + F.escapeHTML(tenure) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-wait">Wait time after due date (days)</label>' +
              '<input id="f-wait" name="waitDays" type="number" min="0" step="1" value="' + F.escapeHTML(existing ? existing.waitDays : 5) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-extra">Extra charge per day after wait (₹)</label>' +
              '<input id="f-extra" name="extraPerDay" type="number" min="0" step="any" value="' + F.escapeHTML(existing ? existing.extraPerDay : 0) + '" />' +
            '</div>' +
          '</div>' +

          '<div class="preview-box" aria-live="polite">' +
            '<div class="preview-item">' +
              '<span class="preview-label">Monthly interest</span>' +
              '<span class="preview-value" id="preview-monthly">' + F.formatINR(preview.monthlyInterest) + '</span>' +
            '</div>' +
            '<div class="preview-item">' +
              '<span class="preview-label">Total interest</span>' +
              '<span class="preview-value" id="preview-total-int">' + F.formatINR(preview.totalInterest) + '</span>' +
            '</div>' +
            '<div class="preview-item">' +
              '<span class="preview-label">Total to receive</span>' +
              '<span class="preview-value" id="preview-total-all">' + F.formatINR(preview.totalAmount) + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="form-grid">' +
            '<div class="field">' +
              '<label for="f-security">Security description</label>' +
              '<input id="f-security" name="securityDesc" type="text" placeholder="e.g. Gold ring, signed cheque, RC copy" value="' + F.escapeHTML(existing ? existing.securityDesc : '') + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label>Security photos (auto-resized to save space)</label>' +
              '<div class="photo-uploader">' +
                '<label class="photo-upload-btn">' +
                  '<input id="f-photos" type="file" accept="image/*" multiple hidden />' +
                  '<span>+ Add photos</span>' +
                '</label>' +
                '<div class="photo-grid" id="draft-photo-grid"></div>' +
                '<span class="field-hint">Tap a photo thumbnail to preview, or × to remove while editing.</span>' +
              '</div>' +
            '</div>' +
            '<div class="field">' +
              '<label for="f-notes">Notes</label>' +
              '<textarea id="f-notes" name="notes" placeholder="Optional reminders or terms...">' + F.escapeHTML(existing ? existing.notes : '') + '</textarea>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
          '<button type="submit" class="btn btn-primary">' + (existing ? 'Save changes' : 'Add client') + '</button>' +
        '</div>' +
      '</form>'
    );

    renderDraftPhotos();
  }

  function renderDraftPhotos() {
    var grid = document.getElementById('draft-photo-grid');
    if (!grid) return;
    if (ui.draftPhotos.length === 0) {
      grid.innerHTML = '';
      return;
    }
    grid.innerHTML = ui.draftPhotos.map(function (p, idx) {
      return (
        '<div class="photo-thumb">' +
          '<img src="' + p.dataUrl + '" alt="' + F.escapeHTML(p.name) + '" data-action="lightbox" data-photo-source="draft" data-photo-idx="' + idx + '" />' +
          '<button type="button" class="photo-remove" data-action="remove-draft-photo" data-index="' + idx + '" aria-label="Remove photo">×</button>' +
        '</div>'
      );
    }).join('');
  }

  /* ---------------- Modals: Add / Edit Borrowed ---------------- */

  function openBorrowedFormModal(loanId) {
    var existing = loanId ? findBorrowed(loanId) : null;
    var amount = existing ? existing.amount : '';
    var rate = existing ? existing.rate : '';
    var tenure = existing ? existing.tenure : 12;
    var preview = C.previewFormValues(amount || 0, rate || 0, tenure || 0);

    openModal(
      '<div class="modal-header">' +
        '<h2 class="modal-title" id="modal-title">' + (existing ? 'Edit Borrowed Loan' : 'Add Borrowed Loan') + '</h2>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<form id="borrowed-form" data-edit-id="' + F.escapeHTML(existing ? existing.id : '') + '">' +
        '<div class="modal-body">' +
          '<div class="form-grid form-grid-2">' +
            '<div class="field is-full">' +
              '<label for="b-lender">Who I took it from *</label>' +
              '<input id="b-lender" name="lenderName" type="text" required placeholder="e.g. Suresh Agarwal" value="' + F.escapeHTML(existing ? existing.lenderName : '') + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="b-amount">Amount taken (₹) *</label>' +
              '<input id="b-amount" name="amount" type="number" min="1" step="any" required placeholder="100000" value="' + F.escapeHTML(amount) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="b-rate">Interest % per month *</label>' +
              '<input id="b-rate" name="rate" type="number" min="0" step="0.01" required placeholder="1.5" value="' + F.escapeHTML(rate) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="b-date">Date taken *</label>' +
              '<input id="b-date" name="dateTaken" type="date" required value="' + F.escapeHTML(existing ? existing.dateTaken : F.todayISO()) + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="b-tenure">Tenure (months) *</label>' +
              '<input id="b-tenure" name="tenure" type="number" min="1" step="1" required value="' + F.escapeHTML(tenure) + '" />' +
            '</div>' +
          '</div>' +

          '<div class="preview-box" aria-live="polite">' +
            '<div class="preview-item">' +
              '<span class="preview-label">Monthly interest to pay</span>' +
              '<span class="preview-value" id="preview-monthly">' + F.formatINR(preview.monthlyInterest) + '</span>' +
            '</div>' +
            '<div class="preview-item">' +
              '<span class="preview-label">Total interest</span>' +
              '<span class="preview-value" id="preview-total-int">' + F.formatINR(preview.totalInterest) + '</span>' +
            '</div>' +
            '<div class="preview-item">' +
              '<span class="preview-label">Total to pay</span>' +
              '<span class="preview-value" id="preview-total-all">' + F.formatINR(preview.totalAmount) + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="field">' +
            '<label for="b-notes">Notes</label>' +
            '<textarea id="b-notes" name="notes" placeholder="Optional details...">' + F.escapeHTML(existing ? existing.notes : '') + '</textarea>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
          '<button type="submit" class="btn btn-primary">' + (existing ? 'Save changes' : 'Add loan') + '</button>' +
        '</div>' +
      '</form>'
    );
  }

  /* ---------------- Modals: Detail Views ---------------- */

  function buildScheduleHTML(m) {
    if (!m.schedule || m.schedule.length === 0) return '';
    return (
      '<div class="detail-section">' +
        '<h3 class="detail-section-title">Monthly Payment Schedule</h3>' +
        '<div class="schedule-list">' +
        m.schedule.map(function (row) {
          var badge = '';
          if (row.isPaid) {
            badge = '<span class="badge badge-active">Paid ' + F.formatDateShort(row.paidDate) + '</span>';
          } else if (row.isNext) {
            badge = '<span class="badge ' + m.badgeClass + '">' + F.escapeHTML(m.statusLabel) + '</span>';
          } else {
            badge = '<span class="badge badge-closed">Upcoming</span>';
          }
          return (
            '<div class="schedule-row ' + (row.isNext ? 'is-next' : '') + '">' +
              '<span class="schedule-month">Month ' + row.monthIndex + '</span>' +
              '<span class="schedule-date">' + F.formatDateShort(row.dueDate) + '</span>' +
              badge +
            '</div>'
          );
        }).join('') +
        '</div>' +
      '</div>'
    );
  }

  function openLentDetailModal(clientId) {
    var c = findLent(clientId);
    if (!c) return;
    var today = F.todayISO();
    var m = C.computeLentMetrics(c, today);

    var photosHTML = '';
    if (c.photos && c.photos.length > 0) {
      photosHTML =
        '<div class="photo-grid">' +
        c.photos.map(function (p, idx) {
          return '<div class="photo-thumb"><img src="' + p.dataUrl + '" alt="' + F.escapeHTML(p.name) + '" data-action="lightbox" data-photo-source="client" data-client-id="' + F.escapeHTML(c.id) + '" data-photo-idx="' + idx + '" /></div>';
        }).join('') +
        '</div>';
    }

    var intHistoryHTML = '';
    if (!c.interestPayments || c.interestPayments.length === 0) {
      intHistoryHTML = '<div class="history-row"><span class="kv-key">No monthly interest payments recorded yet.</span></div>';
    } else {
      intHistoryHTML = c.interestPayments.slice().reverse().map(function (p) {
        var extraTxt = p.extraCharge > 0 ? ' + ' + F.formatINR(p.extraCharge) + ' extra' : '';
        return (
          '<div class="history-row">' +
            '<div>' +
              '<strong>Month ' + p.monthIndex + '</strong> · Paid ' + F.formatDateShort(p.paidDate) +
              (p.note ? '<div class="kpi-meta">' + F.escapeHTML(p.note) + '</div>' : '') +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span class="num">' + F.formatINR(p.totalPaid) + (extraTxt ? ' <span class="kpi-meta">(' + extraTxt + ')</span>' : '') + '</span>' +
              '<button type="button" class="history-del" data-action="del-int-payment" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '" data-pid="' + F.escapeHTML(p.id) + '" title="Remove entry">×</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    var prinHistoryHTML = '';
    if (!c.principalPayments || c.principalPayments.length === 0) {
      prinHistoryHTML = '<div class="history-row"><span class="kv-key">No principal repayments recorded yet.</span></div>';
    } else {
      prinHistoryHTML = c.principalPayments.slice().reverse().map(function (p) {
        return (
          '<div class="history-row">' +
            '<div>' +
              '<strong>' + F.formatDateShort(p.date) + '</strong>' +
              (p.note ? '<div class="kpi-meta">' + F.escapeHTML(p.note) + '</div>' : '') +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span class="num">' + F.formatINR(p.amount) + '</span>' +
              '<button type="button" class="history-del" data-action="del-prin-payment" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '" data-pid="' + F.escapeHTML(p.id) + '" title="Remove entry">×</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    openModal(
      '<div class="modal-header">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '<h2 class="modal-title" id="modal-title">' + F.escapeHTML(c.name) + '</h2>' +
          '<span class="badge ' + m.badgeClass + '">' + F.escapeHTML(m.statusLabel) + '</span>' +
        '</div>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Summary</h3>' +
          '<div class="kv-list">' +
            '<div class="kv-row"><span class="kv-key">Phone</span><span class="kv-val">' + (c.phone ? '<a class="inline-link" href="tel:' + F.escapeHTML(c.phone) + '">' + F.escapeHTML(c.phone) + '</a>' : '—') + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Date given</span><span class="kv-val">' + F.formatDateShort(c.dateGiven) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Original principal</span><span class="kv-val">' + F.formatINR(m.principalOriginal) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Outstanding principal</span><span class="kv-val">' + F.formatINR(m.outstandingPrincipal) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Monthly interest (' + m.rate + '%)</span><span class="kv-val">' + F.formatINR(m.currentMonthlyInterest) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Tenure / Months paid</span><span class="kv-val">' + m.monthsPaid + ' / ' + m.tenure + ' months</span></div>' +
            '<div class="kv-row"><span class="kv-key">Next due date</span><span class="kv-val">' + (m.isClosed ? 'Closed' : F.formatDateShort(m.nextDueDate)) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Grace &amp; daily extra</span><span class="kv-val">' + m.waitDays + 'd grace · ' + F.formatINR(m.extraPerDay) + '/day</span></div>' +
            (m.accruedExtra > 0 ? '<div class="kv-row"><span class="kv-key">Accrued daily extra (' + m.lateDays + 'd)</span><span class="kv-val text-danger">' + F.formatINR(m.accruedExtra) + '</span></div>' : '') +
            '<div class="kv-row"><span class="kv-key">Due now</span><span class="kv-val">' + F.formatINR(m.dueNow) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Total outstanding</span><span class="kv-val">' + F.formatINR(m.totalOutstanding) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Profit earned so far</span><span class="kv-val text-positive">' + F.formatINR(m.profitSoFar) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Expected total profit</span><span class="kv-val">' + F.formatINR(m.expectedTotalProfit) + '</span></div>' +
          '</div>' +
        '</div>' +

        ((c.securityDesc || photosHTML)
          ? '<div class="detail-section">' +
              '<h3 class="detail-section-title">Security</h3>' +
              (c.securityDesc ? '<div class="record-subinfo">' + F.escapeHTML(c.securityDesc) + '</div>' : '') +
              photosHTML +
            '</div>'
          : '') +

        (c.notes
          ? '<div class="detail-section"><h3 class="detail-section-title">Notes</h3><div class="record-subinfo">' + F.escapeHTML(c.notes) + '</div></div>'
          : '') +

        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Monthly Interest History</h3>' +
          '<div class="history-list">' + intHistoryHTML + '</div>' +
        '</div>' +

        buildScheduleHTML(m) +

        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Principal Repayment History</h3>' +
          '<div class="history-list">' + prinHistoryHTML + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="modal-footer" style="justify-content:space-between;">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-sm" data-action="edit-lent" data-id="' + F.escapeHTML(c.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-sm" data-action="toggle-closed" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '">' + (c.closed ? 'Reopen' : 'Mark closed') + '</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-action="delete-record" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '">Delete</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-sm" data-action="invoice" data-id="' + F.escapeHTML(c.id) + '">Invoice</button>' +
          (!m.isClosed
            ? '<button type="button" class="btn ' + (!m.canMarkMonthPaid ? 'btn-primary ' : '') + 'btn-sm" data-action="principal-payment" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '">Pay principal</button>'
            : '') +
          (m.canMarkMonthPaid
            ? '<button type="button" class="btn btn-primary btn-sm" data-action="mark-paid" data-kind="lent" data-id="' + F.escapeHTML(c.id) + '">Mark month ' + m.nextMonthIndex + ' paid</button>'
            : '') +
        '</div>' +
      '</div>'
    );
  }

  function openBorrowedDetailModal(loanId) {
    var l = findBorrowed(loanId);
    if (!l) return;
    var today = F.todayISO();
    var m = C.computeBorrowedMetrics(l, today);

    var intHistoryHTML = '';
    if (!l.interestPayments || l.interestPayments.length === 0) {
      intHistoryHTML = '<div class="history-row"><span class="kv-key">No monthly interest payments recorded yet.</span></div>';
    } else {
      intHistoryHTML = l.interestPayments.slice().reverse().map(function (p) {
        return (
          '<div class="history-row">' +
            '<div>' +
              '<strong>Month ' + p.monthIndex + '</strong> · Paid ' + F.formatDateShort(p.paidDate) +
              (p.note ? '<div class="kpi-meta">' + F.escapeHTML(p.note) + '</div>' : '') +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span class="num">' + F.formatINR(p.interestAmount) + '</span>' +
              '<button type="button" class="history-del" data-action="del-int-payment" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '" data-pid="' + F.escapeHTML(p.id) + '" title="Remove entry">×</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    var prinHistoryHTML = '';
    if (!l.principalPayments || l.principalPayments.length === 0) {
      prinHistoryHTML = '<div class="history-row"><span class="kv-key">No principal repayments recorded yet.</span></div>';
    } else {
      prinHistoryHTML = l.principalPayments.slice().reverse().map(function (p) {
        return (
          '<div class="history-row">' +
            '<div>' +
              '<strong>' + F.formatDateShort(p.date) + '</strong>' +
              (p.note ? '<div class="kpi-meta">' + F.escapeHTML(p.note) + '</div>' : '') +
            '</div>' +
            '<div style="display:flex;align-items:center;gap:8px;">' +
              '<span class="num">' + F.formatINR(p.amount) + '</span>' +
              '<button type="button" class="history-del" data-action="del-prin-payment" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '" data-pid="' + F.escapeHTML(p.id) + '" title="Remove entry">×</button>' +
            '</div>' +
          '</div>'
        );
      }).join('');
    }

    openModal(
      '<div class="modal-header">' +
        '<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;">' +
          '<h2 class="modal-title" id="modal-title">' + F.escapeHTML(l.lenderName) + '</h2>' +
          '<span class="badge ' + m.badgeClass + '">' + F.escapeHTML(m.statusLabel) + '</span>' +
        '</div>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Summary</h3>' +
          '<div class="kv-list">' +
            '<div class="kv-row"><span class="kv-key">Date taken</span><span class="kv-val">' + F.formatDateShort(l.dateTaken) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Original principal</span><span class="kv-val">' + F.formatINR(m.principalOriginal) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Outstanding principal</span><span class="kv-val">' + F.formatINR(m.outstandingPrincipal) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Monthly interest (' + m.rate + '%)</span><span class="kv-val">' + F.formatINR(m.currentMonthlyInterest) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Tenure / Months paid</span><span class="kv-val">' + m.monthsPaid + ' / ' + m.tenure + ' months</span></div>' +
            '<div class="kv-row"><span class="kv-key">Next due date</span><span class="kv-val">' + (m.isClosed ? 'Closed' : F.formatDateShort(m.nextDueDate)) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Interest paid so far</span><span class="kv-val">' + F.formatINR(m.interestPaidSoFar) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Total to pay (orig. schedule)</span><span class="kv-val">' + F.formatINR(m.scheduledTotalPay) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Outstanding amount</span><span class="kv-val">' + F.formatINR(m.totalOutstanding) + '</span></div>' +
          '</div>' +
        '</div>' +

        (l.notes
          ? '<div class="detail-section"><h3 class="detail-section-title">Notes</h3><div class="record-subinfo">' + F.escapeHTML(l.notes) + '</div></div>'
          : '') +

        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Monthly Interest History</h3>' +
          '<div class="history-list">' + intHistoryHTML + '</div>' +
        '</div>' +

        buildScheduleHTML(m) +

        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Principal Repayment History</h3>' +
          '<div class="history-list">' + prinHistoryHTML + '</div>' +
        '</div>' +
      '</div>' +
      '<div class="modal-footer" style="justify-content:space-between;">' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-sm" data-action="edit-borrowed" data-id="' + F.escapeHTML(l.id) + '">Edit</button>' +
          '<button type="button" class="btn btn-sm" data-action="toggle-closed" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '">' + (l.closed ? 'Reopen' : 'Mark closed') + '</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-action="delete-record" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '">Delete</button>' +
        '</div>' +
        '<div style="display:flex;gap:6px;flex-wrap:wrap;">' +
          (!m.isClosed
            ? '<button type="button" class="btn ' + (!m.canMarkMonthPaid ? 'btn-primary ' : '') + 'btn-sm" data-action="principal-payment" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '">Pay principal</button>'
            : '') +
          (m.canMarkMonthPaid
            ? '<button type="button" class="btn btn-primary btn-sm" data-action="mark-paid" data-kind="borrowed" data-id="' + F.escapeHTML(l.id) + '">Mark month ' + m.nextMonthIndex + ' paid</button>'
            : '') +
        '</div>' +
      '</div>'
    );
  }

  /* ---------------- Modals: Mark Month Paid & Principal Payment ---------------- */

  function openMarkPaidModal(kind, id) {
    var today = F.todayISO();
    var isLent = kind === 'lent';
    var rec = isLent ? findLent(id) : findBorrowed(id);
    if (!rec) return;

    var m = isLent ? C.computeLentMetrics(rec, today) : C.computeBorrowedMetrics(rec, today);
    if (!m.canMarkMonthPaid) {
      toast('All ' + m.tenure + ' scheduled months are already paid');
      return;
    }
    var titleName = isLent ? rec.name : rec.lenderName;

    openModal(
      '<div class="modal-header">' +
        '<h2 class="modal-title" id="modal-title">Record Month ' + m.nextMonthIndex + ' of ' + m.tenure + '</h2>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<form id="mark-paid-form" data-kind="' + kind + '" data-id="' + F.escapeHTML(id) + '">' +
        '<div class="modal-body">' +
          '<div class="kv-list">' +
            '<div class="kv-row"><span class="kv-key">' + (isLent ? 'Client (I Lent)' : 'Lender (I Borrowed)') + '</span><span class="kv-val">' + F.escapeHTML(titleName) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Due date (Month ' + m.nextMonthIndex + ')</span><span class="kv-val">' + F.formatDateShort(m.nextDueDate) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Status</span><span class="kv-val"><span class="badge ' + m.badgeClass + '">' + F.escapeHTML(m.statusLabel) + '</span></span></div>' +
            '<div class="kv-row"><span class="kv-key">Monthly interest (' + m.rate + '% of ' + F.formatINR(m.outstandingPrincipal) + ')</span><span class="kv-val">' + F.formatINR(m.currentMonthlyInterest) + '</span></div>' +
            (isLent && m.accruedExtra > 0
              ? '<div class="kv-row"><span class="kv-key">Daily extra (' + m.lateDays + 'd × ' + F.formatINR(m.extraPerDay) + ')</span><span class="kv-val text-danger">' + F.formatINR(m.accruedExtra) + '</span></div>'
              : '') +
          '</div>' +

          '<div class="locked-amount-box">' +
            '<span class="locked-amount-label">Fixed amount to record</span>' +
            '<span class="locked-amount-value">' + F.formatINR(m.dueNow) + '</span>' +
          '</div>' +

          '<div class="form-grid form-grid-2">' +
            '<div class="field">' +
              '<label for="mp-date">Payment date</label>' +
              '<input id="mp-date" name="paidDate" type="date" required value="' + today + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="mp-note">Note (optional)</label>' +
              '<input id="mp-note" name="note" type="text" placeholder="e.g. UPI / Cash" />' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
          '<button type="submit" class="btn btn-primary">Confirm ' + F.formatINR(m.dueNow) + '</button>' +
        '</div>' +
      '</form>'
    );
  }

  function openPrincipalPaymentModal(kind, id) {
    var today = F.todayISO();
    var isLent = kind === 'lent';
    var rec = isLent ? findLent(id) : findBorrowed(id);
    if (!rec) return;

    var m = isLent ? C.computeLentMetrics(rec, today) : C.computeBorrowedMetrics(rec, today);
    var titleName = isLent ? rec.name : rec.lenderName;

    openModal(
      '<div class="modal-header">' +
        '<h2 class="modal-title" id="modal-title">Principal Payment</h2>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<form id="principal-form" data-kind="' + kind + '" data-id="' + F.escapeHTML(id) + '" data-mode="full">' +
        '<div class="modal-body">' +
          '<div class="kv-list">' +
            '<div class="kv-row"><span class="kv-key">' + (isLent ? 'Client (I Lent)' : 'Lender (I Borrowed)') + '</span><span class="kv-val">' + F.escapeHTML(titleName) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Outstanding principal</span><span class="kv-val">' + F.formatINR(m.outstandingPrincipal) + '</span></div>' +
          '</div>' +

          '<div class="segmented-control" role="tablist">' +
            '<button type="button" class="segmented-btn is-active" data-action="principal-mode" data-mode="full" data-amount="' + m.outstandingPrincipal + '">Full Principal</button>' +
            '<button type="button" class="segmented-btn" data-action="principal-mode" data-mode="partial" data-amount="' + m.outstandingPrincipal + '">Partial Amount</button>' +
          '</div>' +

          '<div id="pp-full-box" class="locked-amount-box">' +
            '<span class="locked-amount-label">Full settlement (auto-closes)</span>' +
            '<span class="locked-amount-value">' + F.formatINR(m.outstandingPrincipal) + '</span>' +
          '</div>' +

          '<div id="pp-partial-field" class="field" hidden>' +
            '<label for="pp-amount">Partial principal amount (₹) *</label>' +
            '<input id="pp-amount" name="amount" type="number" min="1" max="' + m.outstandingPrincipal + '" step="any" placeholder="Enter amount below ' + m.outstandingPrincipal + '" />' +
            '<span class="field-hint">Must be less than or equal to ' + F.formatINR(m.outstandingPrincipal) + '.</span>' +
          '</div>' +

          '<div class="form-grid form-grid-2">' +
            '<div class="field">' +
              '<label for="pp-date">Payment date</label>' +
              '<input id="pp-date" name="date" type="date" required value="' + today + '" />' +
            '</div>' +
            '<div class="field">' +
              '<label for="pp-note">Note (optional)</label>' +
              '<input id="pp-note" name="note" type="text" placeholder="e.g. Settlement" />' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="modal-footer">' +
          '<button type="button" class="btn" data-action="close-modal">Cancel</button>' +
          '<button type="submit" class="btn btn-primary" id="pp-submit-btn">Record ' + F.formatINR(m.outstandingPrincipal) + '</button>' +
        '</div>' +
      '</form>'
    );
  }

  /* ---------------- Modal: Invoice ---------------- */

  function openInvoiceModal(clientId) {
    var c = findLent(clientId);
    if (!c) return;
    var today = F.todayISO();
    var m = C.computeLentMetrics(c, today);
    var invoiceText = C.buildLentInvoiceText(c, m, today);

    var waPhone = F.normalizeWhatsAppPhone(c.phone);
    var waUrl = 'https://wa.me/' + waPhone + '?text=' + encodeURIComponent(invoiceText);

    openModal(
      '<div class="modal-header">' +
        '<h2 class="modal-title" id="modal-title">Invoice · ' + F.escapeHTML(c.name) + '</h2>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div class="invoice-paper">' +
          '<div class="invoice-head">' +
            '<div>' +
              '<div style="font-weight:600;font-size:15px;">' + F.escapeHTML(c.name) + '</div>' +
              (c.phone ? '<div class="kpi-meta">' + F.escapeHTML(c.phone) + '</div>' : '') +
              '<div class="kpi-meta">Statement date: ' + F.formatDateShort(today) + '</div>' +
            '</div>' +
            '<span class="badge ' + m.badgeClass + '">' + F.escapeHTML(m.statusLabel) + '</span>' +
          '</div>' +

          '<div class="kv-list">' +
            '<div class="kv-row"><span class="kv-key">Due date (Month ' + m.nextMonthIndex + ')</span><span class="kv-val">' + (m.isClosed ? 'Closed' : F.formatDateShort(m.nextDueDate)) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Principal outstanding</span><span class="kv-val">' + F.formatINR(m.outstandingPrincipal) + '</span></div>' +
            '<div class="kv-row"><span class="kv-key">Monthly interest (' + m.rate + '%)</span><span class="kv-val">' + F.formatINR(m.currentMonthlyInterest) + '</span></div>' +
            '<div class="kv-row">' +
              '<span class="kv-key">Daily extra' + (m.lateDays > 0 ? ' (' + m.lateDays + 'd after ' + m.waitDays + 'd grace)' : '') + '</span>' +
              '<span class="kv-val ' + (m.accruedExtra > 0 ? 'text-danger' : '') + '">' + F.formatINR(m.accruedExtra) + '</span>' +
            '</div>' +
          '</div>' +

          '<div class="invoice-total-box">' +
            '<span>Amount due now</span>' +
            '<span class="num">' + F.formatINR(m.dueNow) + '</span>' +
          '</div>' +
          '<div class="kv-row" style="padding:0;border:0;">' +
            '<span class="kv-key">Total outstanding (Principal + Due now)</span>' +
            '<span class="kv-val num">' + F.formatINR(m.totalOutstanding) + '</span>' +
          '</div>' +
          (c.securityDesc ? '<div class="kpi-meta">Security: ' + F.escapeHTML(c.securityDesc) + '</div>' : '') +
        '</div>' +
      '</div>' +
      '<div class="modal-footer">' +
        '<button type="button" class="btn" data-action="copy-invoice" data-id="' + F.escapeHTML(c.id) + '">Copy invoice text</button>' +
        '<a class="btn btn-primary" href="' + F.escapeHTML(waUrl) + '" target="_blank" rel="noopener noreferrer">Send on WhatsApp</a>' +
      '</div>'
    );
  }

  /* ---------------- Modal: Backup & Restore ---------------- */

  function openBackupModal() {
    var jsonStr = JSON.stringify(appState, null, 2);
    var kb = Math.max(1, Math.round(jsonStr.length / 1024));
    var photoTotal = appState.lent.reduce(function (acc, c) {
      return acc + (c.photos ? c.photos.length : 0);
    }, 0);

    openModal(
      '<div class="modal-header">' +
        '<h2 class="modal-title" id="modal-title">Backup &amp; Restore</h2>' +
        '<button type="button" class="modal-close" data-action="close-modal" aria-label="Close">×</button>' +
      '</div>' +
      '<div class="modal-body">' +
        '<div class="kv-list">' +
          '<div class="kv-row"><span class="kv-key">Lent clients</span><span class="kv-val">' + appState.lent.length + '</span></div>' +
          '<div class="kv-row"><span class="kv-key">Borrowed loans</span><span class="kv-val">' + appState.borrowed.length + '</span></div>' +
          '<div class="kv-row"><span class="kv-key">Security photos stored</span><span class="kv-val">' + photoTotal + '</span></div>' +
          '<div class="kv-row"><span class="kv-key">Backup size</span><span class="kv-val">' + kb + ' KB</span></div>' +
        '</div>' +

        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Export Backup</h3>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
            '<button type="button" class="btn btn-primary" data-action="copy-backup">Copy backup</button>' +
            '<button type="button" class="btn" data-action="download-backup">Download .json</button>' +
          '</div>' +
        '</div>' +

        '<div class="divider-line"></div>' +

        '<div class="detail-section">' +
          '<h3 class="detail-section-title">Restore Backup</h3>' +
          '<div class="field">' +
            '<label for="restore-text">Paste backup JSON or choose a .json file</label>' +
            '<textarea id="restore-text" class="mono" style="min-height:110px;font-size:12px;" placeholder="{ &quot;version&quot;: 1, &quot;lent&quot;: [...], &quot;borrowed&quot;: [...] }"></textarea>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;">' +
            '<button type="button" class="btn btn-primary" data-action="restore-from-text">Restore backup</button>' +
            '<label class="btn">' +
              '<input type="file" id="restore-file-input" accept=".json,application/json" hidden />' +
              '<span>Upload .json file</span>' +
            '</label>' +
          '</div>' +
        '</div>' +

        '<div class="divider-line"></div>' +

        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-sm" data-action="load-sample">Load sample data</button>' +
          '<button type="button" class="btn btn-danger btn-sm" data-action="clear-all">Clear all data</button>' +
        '</div>' +
      '</div>'
    );
  }

  /* ---------------- Event Handlers ---------------- */

  document.addEventListener('click', function (ev) {
    var target = ev.target;

    var tabBtn = target.closest('[data-tab]');
    if (tabBtn) {
      setTab(tabBtn.getAttribute('data-tab'));
      return;
    }

    var lentFilterBtn = target.closest('[data-lent-filter]');
    if (lentFilterBtn) {
      ui.lentFilter = lentFilterBtn.getAttribute('data-lent-filter');
      renderLent();
      return;
    }

    var borrowedFilterBtn = target.closest('[data-borrowed-filter]');
    if (borrowedFilterBtn) {
      ui.borrowedFilter = borrowedFilterBtn.getAttribute('data-borrowed-filter');
      renderBorrowed();
      return;
    }

    var actionEl = target.closest('[data-action]');
    if (!actionEl) {
      if (target === modalBackdrop) closeModal();
      return;
    }

    var action = actionEl.getAttribute('data-action');
    var kind = actionEl.getAttribute('data-kind');
    var id = actionEl.getAttribute('data-id');

    if (action === 'close-modal') {
      closeModal();
    } else if (action === 'lightbox') {
      var pSource = actionEl.getAttribute('data-photo-source');
      var pIdx = parseInt(actionEl.getAttribute('data-photo-idx'), 10);
      var photoObj = null;
      if (pSource === 'draft' && ui.draftPhotos[pIdx]) {
        photoObj = ui.draftPhotos[pIdx];
      } else if (pSource === 'client') {
        var cPhotoOwner = findLent(actionEl.getAttribute('data-client-id'));
        if (cPhotoOwner && cPhotoOwner.photos && cPhotoOwner.photos[pIdx]) {
          photoObj = cPhotoOwner.photos[pIdx];
        }
      }
      if (photoObj && photoObj.dataUrl) openLightbox(photoObj.dataUrl);
    } else if (action === 'new-lent') {
      openLentFormModal(null);
    } else if (action === 'edit-lent') {
      openLentFormModal(id);
    } else if (action === 'view-lent') {
      openLentDetailModal(id);
    } else if (action === 'new-borrowed') {
      openBorrowedFormModal(null);
    } else if (action === 'edit-borrowed') {
      openBorrowedFormModal(id);
    } else if (action === 'view-borrowed') {
      openBorrowedDetailModal(id);
    } else if (action === 'mark-paid') {
      openMarkPaidModal(kind, id);
    } else if (action === 'principal-payment') {
      openPrincipalPaymentModal(kind, id);
    } else if (action === 'invoice') {
      openInvoiceModal(id);
    } else if (action === 'principal-mode') {
      var mode = actionEl.getAttribute('data-mode');
      var fullAmt = actionEl.getAttribute('data-amount');
      var pForm = document.getElementById('principal-form');
      var fullBox = document.getElementById('pp-full-box');
      var partField = document.getElementById('pp-partial-field');
      var partInput = document.getElementById('pp-amount');
      var subBtn = document.getElementById('pp-submit-btn');
      if (pForm) pForm.setAttribute('data-mode', mode);
      var segBtns = document.querySelectorAll('[data-action="principal-mode"]');
      for (var s = 0; s < segBtns.length; s++) {
        segBtns[s].classList.toggle('is-active', segBtns[s].getAttribute('data-mode') === mode);
      }
      if (mode === 'full') {
        if (fullBox) fullBox.hidden = false;
        if (partField) partField.hidden = true;
        if (partInput) {
          partInput.required = false;
          partInput.value = '';
        }
        if (subBtn) subBtn.textContent = 'Record ' + F.formatINR(fullAmt);
      } else {
        if (fullBox) fullBox.hidden = true;
        if (partField) partField.hidden = false;
        if (partInput) {
          partInput.required = true;
          partInput.focus();
        }
        if (subBtn) subBtn.textContent = 'Record partial principal';
      }
    } else if (action === 'remove-draft-photo') {
      var idx = parseInt(actionEl.getAttribute('data-index'), 10);
      if (!Number.isNaN(idx)) {
        ui.draftPhotos.splice(idx, 1);
        renderDraftPhotos();
      }
    } else if (action === 'toggle-closed') {
      var rec = kind === 'lent' ? findLent(id) : findBorrowed(id);
      if (rec) {
        rec.closed = !rec.closed;
        commitState().then(function () {
          toast(rec.closed ? 'Marked as closed' : 'Reopened');
          render();
          if (kind === 'lent') openLentDetailModal(id);
          else openBorrowedDetailModal(id);
        });
      }
    } else if (action === 'delete-record') {
      if (actionEl.getAttribute('data-confirmed') !== 'true') {
        actionEl.setAttribute('data-confirmed', 'true');
        actionEl.textContent = 'Confirm delete?';
        return;
      }
      if (kind === 'lent') {
        appState.lent = appState.lent.filter(function (c) { return c.id !== id; });
      } else {
        appState.borrowed = appState.borrowed.filter(function (l) { return l.id !== id; });
      }
      commitState().then(function () {
        closeModal();
        render();
        toast('Deleted');
      });
    } else if (action === 'del-int-payment') {
      var pid = actionEl.getAttribute('data-pid');
      var rInt = kind === 'lent' ? findLent(id) : findBorrowed(id);
      if (rInt) {
        rInt.interestPayments = (rInt.interestPayments || []).filter(function (p) { return p.id !== pid; });
        // Re-index monthIndex cleanly
        rInt.interestPayments.forEach(function (p, i) { p.monthIndex = i + 1; });
        commitState().then(function () {
          render();
          if (kind === 'lent') openLentDetailModal(id);
          else openBorrowedDetailModal(id);
          toast('Payment entry removed');
        });
      }
    } else if (action === 'del-prin-payment') {
      var ppid = actionEl.getAttribute('data-pid');
      var rPrin = kind === 'lent' ? findLent(id) : findBorrowed(id);
      if (rPrin) {
        rPrin.principalPayments = (rPrin.principalPayments || []).filter(function (p) { return p.id !== ppid; });
        if (rPrin.closed) {
          var mCheck = kind === 'lent' ? C.computeLentMetrics(rPrin) : C.computeBorrowedMetrics(rPrin);
          if (mCheck.outstandingPrincipal > 0) rPrin.closed = false;
        }
        commitState().then(function () {
          render();
          if (kind === 'lent') openLentDetailModal(id);
          else openBorrowedDetailModal(id);
          toast('Principal entry removed');
        });
      }
    } else if (action === 'copy-invoice') {
      var client = findLent(id);
      if (client) {
        var invMetrics = C.computeLentMetrics(client, F.todayISO());
        var txt = C.buildLentInvoiceText(client, invMetrics, F.todayISO());
        copyText(txt).then(function () {
          toast('Invoice copied to clipboard');
        }).catch(function () {
          toast('Could not copy automatically');
        });
      }
    } else if (action === 'copy-backup') {
      copyText(JSON.stringify(appState, null, 2)).then(function () {
        toast('Backup JSON copied to clipboard');
      }).catch(function () {
        toast('Copy failed — try Download .json');
      });
    } else if (action === 'download-backup') {
      var blob = new Blob([JSON.stringify(appState, null, 2)], { type: 'application/json' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'ledger-backup-' + F.todayISO() + '.json';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      toast('Backup downloaded');
    } else if (action === 'restore-from-text') {
      var ta = document.getElementById('restore-text');
      if (!ta || !ta.value.trim()) {
        toast('Paste backup JSON first');
        return;
      }
      restoreFromJSONString(ta.value.trim());
    } else if (action === 'load-sample') {
      if ((appState.lent.length > 0 || appState.borrowed.length > 0) && actionEl.getAttribute('data-confirmed') !== 'true') {
        actionEl.setAttribute('data-confirmed', 'true');
        actionEl.textContent = 'Replace current data?';
        return;
      }
      appState = S.createSampleState();
      commitState().then(function () {
        closeModal();
        render();
        toast('Sample data loaded');
      });
    } else if (action === 'clear-all') {
      if (actionEl.getAttribute('data-confirmed') !== 'true') {
        actionEl.setAttribute('data-confirmed', 'true');
        actionEl.textContent = 'Confirm clear all?';
        return;
      }
      appState = S.defaultState();
      commitState().then(function () {
        closeModal();
        render();
        toast('All browser data cleared');
      });
    }
  });

  function restoreFromJSONString(rawText) {
    try {
      var parsed = JSON.parse(rawText);
      if (!parsed || typeof parsed !== 'object' || (!Array.isArray(parsed.lent) && !Array.isArray(parsed.borrowed))) {
        toast('Invalid backup format');
        return;
      }
      appState = S.normalizeState(parsed);
      commitState().then(function () {
        closeModal();
        render();
        toast('Backup restored (' + appState.lent.length + ' lent, ' + appState.borrowed.length + ' borrowed)');
      });
    } catch (e) {
      toast('Invalid JSON — please check the backup text');
    }
  }

  document.addEventListener('input', function (ev) {
    var target = ev.target;
    if (target.id === 'lent-search-input') {
      ui.lentSearch = target.value;
      var lentSlot = document.getElementById('lent-records-slot');
      if (lentSlot) lentSlot.innerHTML = buildLentListHTML();
      return;
    }
    if (target.id === 'borrowed-search-input') {
      ui.borrowedSearch = target.value;
      var borrowedSlot = document.getElementById('borrowed-records-slot');
      if (borrowedSlot) borrowedSlot.innerHTML = buildBorrowedListHTML();
      return;
    }

    var form = target.closest('#lent-form, #borrowed-form');
    if (form) {
      var amountEl = form.querySelector('[name="amount"]');
      var rateEl = form.querySelector('[name="rate"]');
      var tenureEl = form.querySelector('[name="tenure"]');
      var prev = C.previewFormValues(
        amountEl ? amountEl.value : 0,
        rateEl ? rateEl.value : 0,
        tenureEl ? tenureEl.value : 0
      );
      var pm = document.getElementById('preview-monthly');
      var pi = document.getElementById('preview-total-int');
      var pa = document.getElementById('preview-total-all');
      if (pm) pm.textContent = F.formatINR(prev.monthlyInterest);
      if (pi) pi.textContent = F.formatINR(prev.totalInterest);
      if (pa) pa.textContent = F.formatINR(prev.totalAmount);
    }
  });

  document.addEventListener('change', function (ev) {
    var target = ev.target;

    if (target.id === 'f-photos' && target.files && target.files.length > 0) {
      var files = Array.prototype.slice.call(target.files);
      Promise.all(files.map(function (file) {
        return S.resizeImageFile(file, 900, 0.72);
      })).then(function (resized) {
        ui.draftPhotos = ui.draftPhotos.concat(resized);
        renderDraftPhotos();
        toast('Added ' + resized.length + ' resized photo' + (resized.length === 1 ? '' : 's'));
      }).catch(function () {
        toast('Could not process one of the selected images');
      });
      target.value = '';
      return;
    }

    if (target.id === 'restore-file-input' && target.files && target.files[0]) {
      var reader = new FileReader();
      reader.onload = function (e) {
        restoreFromJSONString(e.target.result);
      };
      reader.readAsText(target.files[0]);
      target.value = '';
    }
  });

  document.addEventListener('submit', function (ev) {
    var form = ev.target;
    if (form.id === 'lent-form') {
      ev.preventDefault();
      var fd = new FormData(form);
      var editId = form.getAttribute('data-edit-id');
      var payload = {
        name: String(fd.get('name') || '').trim(),
        phone: String(fd.get('phone') || '').trim(),
        amount: Math.max(0, Number(fd.get('amount')) || 0),
        rate: Math.max(0, Number(fd.get('rate')) || 0),
        dateGiven: String(fd.get('dateGiven') || F.todayISO()),
        tenure: Math.max(1, parseInt(fd.get('tenure'), 10) || 1),
        waitDays: Math.max(0, parseInt(fd.get('waitDays'), 10) || 0),
        extraPerDay: Math.max(0, Number(fd.get('extraPerDay')) || 0),
        securityDesc: String(fd.get('securityDesc') || '').trim(),
        photos: ui.draftPhotos.slice(),
        notes: String(fd.get('notes') || '').trim()
      };

      if (!payload.name || payload.amount <= 0) {
        toast('Enter client name and valid amount');
        return;
      }

      if (editId) {
        var existingClient = findLent(editId);
        if (existingClient) {
          Object.assign(existingClient, payload);
        }
      } else {
        appState.lent.unshift(Object.assign({
          id: S.makeId('lent'),
          closed: false,
          interestPayments: [],
          principalPayments: [],
          createdAt: new Date().toISOString()
        }, payload));
      }

      commitState().then(function () {
        closeModal();
        render();
        toast(editId ? 'Client updated' : 'Client added');
      });
      return;
    }

    if (form.id === 'borrowed-form') {
      ev.preventDefault();
      var bfd = new FormData(form);
      var bEditId = form.getAttribute('data-edit-id');
      var bPayload = {
        lenderName: String(bfd.get('lenderName') || '').trim(),
        amount: Math.max(0, Number(bfd.get('amount')) || 0),
        rate: Math.max(0, Number(bfd.get('rate')) || 0),
        dateTaken: String(bfd.get('dateTaken') || F.todayISO()),
        tenure: Math.max(1, parseInt(bfd.get('tenure'), 10) || 1),
        notes: String(bfd.get('notes') || '').trim()
      };

      if (!bPayload.lenderName || bPayload.amount <= 0) {
        toast('Enter lender name and valid amount');
        return;
      }

      if (bEditId) {
        var existingLoan = findBorrowed(bEditId);
        if (existingLoan) {
          Object.assign(existingLoan, bPayload);
        }
      } else {
        appState.borrowed.unshift(Object.assign({
          id: S.makeId('borr'),
          closed: false,
          interestPayments: [],
          principalPayments: [],
          createdAt: new Date().toISOString()
        }, bPayload));
      }

      commitState().then(function () {
        closeModal();
        render();
        toast(bEditId ? 'Loan updated' : 'Loan added');
      });
      return;
    }

    if (form.id === 'mark-paid-form') {
      ev.preventDefault();
      var kind = form.getAttribute('data-kind');
      var id = form.getAttribute('data-id');
      var isLent = kind === 'lent';
      var rec = isLent ? findLent(id) : findBorrowed(id);
      if (!rec) return;

      var m = isLent ? C.computeLentMetrics(rec) : C.computeBorrowedMetrics(rec);
      if (!m.canMarkMonthPaid) {
        toast('All ' + m.tenure + ' scheduled months are already paid');
        return;
      }

      var mfd = new FormData(form);
      var interestAmount = m.currentMonthlyInterest;
      var extraCharge = isLent ? m.accruedExtra : 0;
      var paidDate = String(mfd.get('paidDate') || F.todayISO());
      var note = String(mfd.get('note') || '').trim();

      if (!Array.isArray(rec.interestPayments)) rec.interestPayments = [];
      rec.interestPayments.push({
        id: S.makeId(isLent ? 'ip' : 'bp'),
        monthIndex: m.nextMonthIndex,
        dueDate: m.nextDueDate,
        paidDate: paidDate,
        interestAmount: interestAmount,
        extraCharge: extraCharge,
        totalPaid: F.roundMoney(interestAmount + extraCharge),
        note: note
      });

      commitState().then(function () {
        closeModal();
        render();
        toast('Month ' + m.nextMonthIndex + ' marked paid');
      });
      return;
    }

    if (form.id === 'principal-form') {
      ev.preventDefault();
      var pKind = form.getAttribute('data-kind');
      var pId = form.getAttribute('data-id');
      var pMode = form.getAttribute('data-mode') || 'full';
      var pIsLent = pKind === 'lent';
      var pRec = pIsLent ? findLent(pId) : findBorrowed(pId);
      if (!pRec) return;

      var pm = pIsLent ? C.computeLentMetrics(pRec) : C.computeBorrowedMetrics(pRec);
      var pfd = new FormData(form);
      var pAmt = pMode === 'full'
        ? pm.outstandingPrincipal
        : F.roundMoney(Math.max(0, Number(pfd.get('amount')) || 0));

      if (pAmt <= 0 || pAmt > pm.outstandingPrincipal + 0.01) {
        toast('Enter an amount up to ' + F.formatINR(pm.outstandingPrincipal));
        return;
      }

      if (!Array.isArray(pRec.principalPayments)) pRec.principalPayments = [];
      pRec.principalPayments.push({
        id: S.makeId('pp'),
        date: String(pfd.get('date') || F.todayISO()),
        amount: Math.min(pAmt, pm.outstandingPrincipal),
        note: String(pfd.get('note') || '').trim()
      });

      var updated = pIsLent ? C.computeLentMetrics(pRec) : C.computeBorrowedMetrics(pRec);
      if (updated.outstandingPrincipal <= 0) {
        pRec.closed = true;
      }

      commitState().then(function () {
        closeModal();
        render();
        toast(updated.outstandingPrincipal <= 0 ? 'Principal settled & closed' : 'Principal payment recorded');
      });
    }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (!lightboxEl.hidden) closeLightbox();
      else if (!modalBackdrop.hidden) closeModal();
    }
  });

  document.getElementById('lightbox-close').addEventListener('click', closeLightbox);
  lightboxEl.addEventListener('click', function (ev) {
    if (ev.target === lightboxEl) closeLightbox();
  });

  document.getElementById('btn-theme-desktop').addEventListener('click', toggleTheme);
  document.getElementById('btn-theme-mobile').addEventListener('click', toggleTheme);
  document.getElementById('btn-backup-desktop').addEventListener('click', openBackupModal);
  document.getElementById('btn-backup-mobile').addEventListener('click', openBackupModal);

  /* ---------------- Bootstrap ---------------- */

  function registerServiceWorker() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.protocol === 'http:')) {
      navigator.serviceWorker.register('./sw.js').catch(function () {});
    }
  }

  function init() {
    updateThemeUI();
    registerServiceWorker();
    S.loadState().then(function (loaded) {
      appState = loaded;
      render();
    });
  }

  init();
})(window);
