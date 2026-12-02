(function (global) {
  'use strict';

  /**
   * Format a numeric amount in strict Indian Rupee grouping (3, 2, 2...).
   * Avoids ICU locale inconsistencies across devices.
   */
  function formatINR(value) {
    var num = Number(value);
    if (!Number.isFinite(num)) num = 0;

    var negative = num < 0;
    var abs = Math.abs(num);
    var rounded = Math.round(abs * 100) / 100;

    var fixed = rounded.toFixed(2);
    var parts = fixed.split('.');
    var intPart = parts[0];
    var decPart = parts[1];

    var formattedInt;
    if (intPart.length <= 3) {
      formattedInt = intPart;
    } else {
      var lastThree = intPart.slice(-3);
      var rest = intPart.slice(0, -3);
      formattedInt = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + lastThree;
    }

    var result = '₹' + formattedInt + (decPart === '00' ? '' : '.' + decPart);
    return negative ? '-' + result : result;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
  }

  function parseISODate(iso) {
    if (!iso || typeof iso !== 'string') return null;
    var match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso.trim());
    if (!match) return null;
    return {
      y: parseInt(match[1], 10),
      m: parseInt(match[2], 10),
      d: parseInt(match[3], 10)
    };
  }

  function daysInMonth(year, month1To12) {
    return new Date(Date.UTC(year, month1To12, 0)).getUTCDate();
  }

  /**
   * Add calendar months while preserving the anchor day when possible
   * (e.g. Jan 31 + 1m -> Feb 28/29, Jan 31 + 2m -> Mar 31).
   */
  function addMonthsAnchor(iso, monthsToAdd) {
    var p = parseISODate(iso);
    if (!p) return todayISO();

    var totalMonths = p.y * 12 + (p.m - 1) + monthsToAdd;
    var newYear = Math.floor(totalMonths / 12);
    var newMonth = (((totalMonths % 12) + 12) % 12) + 1;
    var maxDay = daysInMonth(newYear, newMonth);
    var newDay = Math.min(p.d, maxDay);

    return newYear + '-' + pad2(newMonth) + '-' + pad2(newDay);
  }

  function addDaysISO(iso, days) {
    var p = parseISODate(iso);
    if (!p) return todayISO();
    var dt = new Date(Date.UTC(p.y, p.m - 1, p.d + days));
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }

  /**
   * Integer day difference: targetISO - fromISO.
   * Positive = target is in the future. Negative = target is in the past.
   */
  function diffDays(targetISO, fromISO) {
    var t = parseISODate(targetISO);
    var f = parseISODate(fromISO);
    if (!t || !f) return 0;
    var tMs = Date.UTC(t.y, t.m - 1, t.d);
    var fMs = Date.UTC(f.y, f.m - 1, f.d);
    return Math.round((tMs - fMs) / 86400000);
  }

  var MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  function formatDateShort(iso) {
    var p = parseISODate(iso);
    if (!p) return '—';
    return p.d + ' ' + MONTHS_SHORT[p.m - 1] + ' ' + p.y;
  }

  function toCalendarStamp(iso) {
    var p = parseISODate(iso);
    if (!p) return '';
    return String(p.y) + pad2(p.m) + pad2(p.d);
  }

  function normalizeWhatsAppPhone(phone) {
    var digits = String(phone || '').replace(/\D/g, '');
    if (!digits) return '';
    if (digits.length === 10) return '91' + digits;
    if (digits.length === 11 && digits.startsWith('0')) return '91' + digits.slice(1);
    return digits;
  }

  function escapeHTML(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function roundMoney(val) {
    return Math.round((Number(val) || 0) * 100) / 100;
  }

  global.LedgerFormat = {
    formatINR: formatINR,
    todayISO: todayISO,
    parseISODate: parseISODate,
    addMonthsAnchor: addMonthsAnchor,
    addDaysISO: addDaysISO,
    diffDays: diffDays,
    formatDateShort: formatDateShort,
    toCalendarStamp: toCalendarStamp,
    normalizeWhatsAppPhone: normalizeWhatsAppPhone,
    escapeHTML: escapeHTML,
    roundMoney: roundMoney
  };
})(window);
