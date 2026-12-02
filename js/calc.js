(function (global) {
  'use strict';

  var F = global.LedgerFormat;

  function sumBy(arr, fn) {
    if (!Array.isArray(arr)) return 0;
    var total = 0;
    for (var i = 0; i < arr.length; i++) {
      total += Number(fn(arr[i])) || 0;
    }
    return total;
  }

  function previewFormValues(amount, rate, tenure) {
    var principal = Math.max(0, Number(amount) || 0);
    var monthlyRate = Math.max(0, Number(rate) || 0);
    var months = Math.max(0, parseInt(tenure, 10) || 0);

    var monthlyInterest = F.roundMoney(principal * (monthlyRate / 100));
    var totalInterest = F.roundMoney(monthlyInterest * months);
    var totalAmount = F.roundMoney(principal + totalInterest);

    return {
      monthlyInterest: monthlyInterest,
      totalInterest: totalInterest,
      totalAmount: totalAmount
    };
  }

  function buildMonthlySchedule(startDate, tenure, interestPayments, isClosed) {
    var schedule = [];
    for (var i = 1; i <= tenure; i++) {
      var p = interestPayments[i - 1] || null;
      schedule.push({
        monthIndex: i,
        dueDate: F.addMonthsAnchor(startDate, i),
        isPaid: Boolean(p),
        paidDate: p ? p.paidDate : null,
        payment: p,
        isNext: !isClosed && i === interestPayments.length + 1
      });
    }
    return schedule;
  }

  function computeLentMetrics(client, today) {
    var refToday = today || F.todayISO();
    var principalOriginal = Math.max(0, Number(client.amount) || 0);
    var principalPaid = F.roundMoney(sumBy(client.principalPayments, function (p) { return p.amount; }));
    var outstandingPrincipal = Math.max(0, F.roundMoney(principalOriginal - principalPaid));

    var rate = Math.max(0, Number(client.rate) || 0);
    var tenure = Math.max(1, parseInt(client.tenure, 10) || 1);
    var waitDays = Math.max(0, parseInt(client.waitDays, 10) || 0);
    var extraPerDay = Math.max(0, Number(client.extraPerDay) || 0);

    var initialMonthlyInterest = F.roundMoney(principalOriginal * (rate / 100));
    var currentMonthlyInterest = F.roundMoney(outstandingPrincipal * (rate / 100));
    var scheduledTotalInterest = F.roundMoney(initialMonthlyInterest * tenure);
    var scheduledTotalReceive = F.roundMoney(principalOriginal + scheduledTotalInterest);

    var interestPayments = Array.isArray(client.interestPayments) ? client.interestPayments : [];
    var monthsPaid = interestPayments.length;
    var interestEarned = F.roundMoney(sumBy(interestPayments, function (p) { return p.interestAmount; }));
    var extraCollected = F.roundMoney(sumBy(interestPayments, function (p) { return p.extraCharge; }));
    var profitSoFar = F.roundMoney(interestEarned + extraCollected);

    var isClosed = Boolean(client.closed) || outstandingPrincipal <= 0;
    var isTenureComplete = !isClosed && monthsPaid >= tenure;
    var canMarkMonthPaid = !isClosed && monthsPaid < tenure;
    var remainingTenureMonths = isClosed ? 0 : Math.max(0, tenure - monthsPaid);
    var expectedTotalProfit = F.roundMoney(profitSoFar + remainingTenureMonths * currentMonthlyInterest);

    var nextMonthIndex = Math.min(tenure, monthsPaid + 1);
    var nextDueDate = F.addMonthsAnchor(client.dateGiven, nextMonthIndex);
    var daysUntilDue = F.diffDays(nextDueDate, refToday);
    var daysPastDue = daysUntilDue < 0 ? -daysUntilDue : 0;

    var statusKey = 'active';
    var statusLabel = 'Active';
    var badgeClass = 'badge-active';
    var lateDays = 0;
    var accruedExtra = 0;

    if (isClosed) {
      statusKey = 'closed';
      statusLabel = 'Closed';
      badgeClass = 'badge-closed';
    } else if (isTenureComplete) {
      statusKey = 'due';
      statusLabel = 'Principal due';
      badgeClass = 'badge-due';
    } else if (daysUntilDue > 7) {
      statusKey = 'active';
      statusLabel = 'Active';
      badgeClass = 'badge-active';
    } else if (daysUntilDue >= 0) {
      statusKey = 'due';
      statusLabel = daysUntilDue === 0
        ? 'Due today'
        : 'Due in ' + daysUntilDue + (daysUntilDue === 1 ? ' day' : ' days');
      badgeClass = 'badge-due';
    } else if (daysPastDue <= waitDays) {
      statusKey = 'waiting';
      statusLabel = 'Waiting period (' + daysPastDue + '/' + waitDays + 'd)';
      badgeClass = 'badge-waiting';
    } else {
      statusKey = 'overdue';
      lateDays = daysPastDue - waitDays;
      accruedExtra = F.roundMoney(lateDays * extraPerDay);
      statusLabel = 'Overdue (' + lateDays + 'd)';
      badgeClass = 'badge-overdue';
    }

    var dueNow = isClosed ? 0 : (isTenureComplete ? 0 : F.roundMoney(currentMonthlyInterest + accruedExtra));
    var totalOutstanding = isClosed ? 0 : F.roundMoney(outstandingPrincipal + dueNow);
    var isReminder = !isClosed && !isTenureComplete && daysUntilDue <= 7;
    var schedule = buildMonthlySchedule(client.dateGiven, tenure, interestPayments, isClosed);

    return {
      principalOriginal: principalOriginal,
      principalPaid: principalPaid,
      outstandingPrincipal: outstandingPrincipal,
      rate: rate,
      tenure: tenure,
      waitDays: waitDays,
      extraPerDay: extraPerDay,
      initialMonthlyInterest: initialMonthlyInterest,
      currentMonthlyInterest: currentMonthlyInterest,
      scheduledTotalInterest: scheduledTotalInterest,
      scheduledTotalReceive: scheduledTotalReceive,
      monthsPaid: monthsPaid,
      interestEarned: interestEarned,
      extraCollected: extraCollected,
      profitSoFar: profitSoFar,
      expectedTotalProfit: expectedTotalProfit,
      nextMonthIndex: nextMonthIndex,
      nextDueDate: nextDueDate,
      daysUntilDue: daysUntilDue,
      daysPastDue: daysPastDue,
      lateDays: lateDays,
      accruedExtra: accruedExtra,
      dueNow: dueNow,
      totalOutstanding: totalOutstanding,
      isClosed: isClosed,
      isTenureComplete: isTenureComplete,
      canMarkMonthPaid: canMarkMonthPaid,
      statusKey: statusKey,
      statusLabel: statusLabel,
      badgeClass: badgeClass,
      isReminder: isReminder,
      schedule: schedule
    };
  }

  function computeBorrowedMetrics(loan, today) {
    var refToday = today || F.todayISO();
    var principalOriginal = Math.max(0, Number(loan.amount) || 0);
    var principalPaid = F.roundMoney(sumBy(loan.principalPayments, function (p) { return p.amount; }));
    var outstandingPrincipal = Math.max(0, F.roundMoney(principalOriginal - principalPaid));

    var rate = Math.max(0, Number(loan.rate) || 0);
    var tenure = Math.max(1, parseInt(loan.tenure, 10) || 1);

    var initialMonthlyInterest = F.roundMoney(principalOriginal * (rate / 100));
    var currentMonthlyInterest = F.roundMoney(outstandingPrincipal * (rate / 100));
    var scheduledTotalInterest = F.roundMoney(initialMonthlyInterest * tenure);
    var scheduledTotalPay = F.roundMoney(principalOriginal + scheduledTotalInterest);

    var interestPayments = Array.isArray(loan.interestPayments) ? loan.interestPayments : [];
    var monthsPaid = interestPayments.length;
    var interestPaidSoFar = F.roundMoney(sumBy(interestPayments, function (p) { return p.interestAmount; }));

    var isClosed = Boolean(loan.closed) || outstandingPrincipal <= 0;
    var isTenureComplete = !isClosed && monthsPaid >= tenure;
    var canMarkMonthPaid = !isClosed && monthsPaid < tenure;
    var nextMonthIndex = Math.min(tenure, monthsPaid + 1);
    var nextDueDate = F.addMonthsAnchor(loan.dateTaken, nextMonthIndex);
    var daysUntilDue = F.diffDays(nextDueDate, refToday);
    var daysPastDue = daysUntilDue < 0 ? -daysUntilDue : 0;

    var statusKey = 'active';
    var statusLabel = 'Active';
    var badgeClass = 'badge-active';

    if (isClosed) {
      statusKey = 'closed';
      statusLabel = 'Closed';
      badgeClass = 'badge-closed';
    } else if (isTenureComplete) {
      statusKey = 'due';
      statusLabel = 'Principal due';
      badgeClass = 'badge-due';
    } else if (daysUntilDue > 7) {
      statusKey = 'active';
      statusLabel = 'Active';
      badgeClass = 'badge-active';
    } else if (daysUntilDue >= 0) {
      statusKey = 'due';
      statusLabel = daysUntilDue === 0
        ? 'Due today'
        : 'Due in ' + daysUntilDue + (daysUntilDue === 1 ? ' day' : ' days');
      badgeClass = 'badge-due';
    } else {
      statusKey = 'overdue';
      statusLabel = 'Overdue (' + daysPastDue + 'd)';
      badgeClass = 'badge-overdue';
    }

    var dueNow = isClosed ? 0 : (isTenureComplete ? 0 : currentMonthlyInterest);
    var totalOutstanding = isClosed ? 0 : F.roundMoney(outstandingPrincipal + dueNow);
    var isReminder = !isClosed && !isTenureComplete && daysUntilDue <= 7;
    var schedule = buildMonthlySchedule(loan.dateTaken, tenure, interestPayments, isClosed);

    return {
      principalOriginal: principalOriginal,
      principalPaid: principalPaid,
      outstandingPrincipal: outstandingPrincipal,
      rate: rate,
      tenure: tenure,
      initialMonthlyInterest: initialMonthlyInterest,
      currentMonthlyInterest: currentMonthlyInterest,
      scheduledTotalInterest: scheduledTotalInterest,
      scheduledTotalPay: scheduledTotalPay,
      monthsPaid: monthsPaid,
      interestPaidSoFar: interestPaidSoFar,
      nextMonthIndex: nextMonthIndex,
      nextDueDate: nextDueDate,
      daysUntilDue: daysUntilDue,
      daysPastDue: daysPastDue,
      dueNow: dueNow,
      totalOutstanding: totalOutstanding,
      isClosed: isClosed,
      isTenureComplete: isTenureComplete,
      canMarkMonthPaid: canMarkMonthPaid,
      statusKey: statusKey,
      statusLabel: statusLabel,
      badgeClass: badgeClass,
      isReminder: isReminder,
      schedule: schedule
    };
  }

  function computeOverview(state, today) {
    var refToday = today || F.todayISO();
    var lentList = Array.isArray(state.lent) ? state.lent : [];
    var borrowedList = Array.isArray(state.borrowed) ? state.borrowed : [];

    var lentPrincipalOutside = 0;
    var lentMonthlyInterest = 0;
    var profitEarnedSoFar = 0;
    var expectedTotalProfit = 0;
    var overdueClientsCount = 0;
    var waitingClientsCount = 0;

    var borrowedPrincipalOwed = 0;
    var borrowedMonthlyInterest = 0;
    var interestPaidSoFar = 0;

    var reminders = [];

    for (var i = 0; i < lentList.length; i++) {
      var client = lentList[i];
      var lm = computeLentMetrics(client, refToday);
      if (!lm.isClosed) {
        lentPrincipalOutside += lm.outstandingPrincipal;
        lentMonthlyInterest += lm.currentMonthlyInterest;
      }
      profitEarnedSoFar += lm.profitSoFar;
      expectedTotalProfit += lm.expectedTotalProfit;
      if (lm.statusKey === 'overdue') overdueClientsCount++;
      if (lm.statusKey === 'waiting') waitingClientsCount++;

      if (lm.isReminder) {
        reminders.push({
          kind: 'lent',
          id: client.id,
          name: client.name,
          phone: client.phone || '',
          record: client,
          metrics: lm,
          daysUntilDue: lm.daysUntilDue,
          nextDueDate: lm.nextDueDate,
          dueNow: lm.dueNow
        });
      }
    }

    for (var j = 0; j < borrowedList.length; j++) {
      var loan = borrowedList[j];
      var bm = computeBorrowedMetrics(loan, refToday);
      if (!bm.isClosed) {
        borrowedPrincipalOwed += bm.outstandingPrincipal;
        borrowedMonthlyInterest += bm.currentMonthlyInterest;
      }
      interestPaidSoFar += bm.interestPaidSoFar;

      if (bm.isReminder) {
        reminders.push({
          kind: 'borrowed',
          id: loan.id,
          name: loan.lenderName,
          phone: '',
          record: loan,
          metrics: bm,
          daysUntilDue: bm.daysUntilDue,
          nextDueDate: bm.nextDueDate,
          dueNow: bm.dueNow
        });
      }
    }

    reminders.sort(function (a, b) {
      if (a.daysUntilDue !== b.daysUntilDue) return a.daysUntilDue - b.daysUntilDue;
      return a.name.localeCompare(b.name);
    });

    return {
      lentPrincipalOutside: F.roundMoney(lentPrincipalOutside),
      lentMonthlyInterest: F.roundMoney(lentMonthlyInterest),
      profitEarnedSoFar: F.roundMoney(profitEarnedSoFar),
      expectedTotalProfit: F.roundMoney(expectedTotalProfit),
      overdueClientsCount: overdueClientsCount,
      waitingClientsCount: waitingClientsCount,
      borrowedPrincipalOwed: F.roundMoney(borrowedPrincipalOwed),
      borrowedMonthlyInterest: F.roundMoney(borrowedMonthlyInterest),
      interestPaidSoFar: F.roundMoney(interestPaidSoFar),
      netMonthly: F.roundMoney(lentMonthlyInterest - borrowedMonthlyInterest),
      reminders: reminders
    };
  }

  function buildLentInvoiceText(client, metrics, today) {
    var refToday = today || F.todayISO();
    var lines = [
      'PAYMENT STATEMENT',
      'Client: ' + client.name,
      'Statement Date: ' + F.formatDateShort(refToday),
      'Due Date (Month ' + metrics.nextMonthIndex + '): ' + F.formatDateShort(metrics.nextDueDate),
      'Status: ' + metrics.statusLabel,
      '',
      'Principal Outstanding: ' + F.formatINR(metrics.outstandingPrincipal),
      'Monthly Interest (' + metrics.rate + '%): ' + F.formatINR(metrics.currentMonthlyInterest)
    ];

    if (metrics.accruedExtra > 0) {
      lines.push(
        'Daily Extra (' + metrics.lateDays + 'd after ' + metrics.waitDays + 'd grace @ ' +
        F.formatINR(metrics.extraPerDay) + '/day): ' + F.formatINR(metrics.accruedExtra)
      );
    } else if (metrics.extraPerDay > 0) {
      lines.push('Daily Extra: ' + F.formatINR(0));
    }

    lines.push('Amount Due Now: ' + F.formatINR(metrics.dueNow));
    lines.push('Total Outstanding (Principal + Due Now): ' + F.formatINR(metrics.totalOutstanding));

    if (client.securityDesc) {
      lines.push('');
      lines.push('Security: ' + client.securityDesc);
    }

    return lines.join('\n');
  }

  function buildGoogleCalendarURL(reminder, today) {
    var refToday = today || F.todayISO();
    var eventDate = reminder.nextDueDate >= refToday ? reminder.nextDueDate : refToday;
    var nextDay = F.addDaysISO(eventDate, 1);
    var startStamp = F.toCalendarStamp(eventDate);
    var endStamp = F.toCalendarStamp(nextDay);

    var isLent = reminder.kind === 'lent';
    var title = (isLent ? 'Collect interest: ' : 'Pay interest: ') +
      reminder.name + ' (' + F.formatINR(reminder.dueNow) + ')';

    var detailLines = [
      isLent ? 'Section: I Lent' : 'Section: I Borrowed',
      'Name: ' + reminder.name,
      'Original Due Date: ' + F.formatDateShort(reminder.nextDueDate),
      'Status: ' + reminder.metrics.statusLabel,
      'Principal Outstanding: ' + F.formatINR(reminder.metrics.outstandingPrincipal),
      'Monthly Interest: ' + F.formatINR(reminder.metrics.currentMonthlyInterest)
    ];

    if (isLent && reminder.metrics.accruedExtra > 0) {
      detailLines.push('Daily Extra Accrued: ' + F.formatINR(reminder.metrics.accruedExtra));
    }
    detailLines.push('Total Due Now: ' + F.formatINR(reminder.dueNow));
    if (reminder.record.notes) {
      detailLines.push('Notes: ' + reminder.record.notes);
    }

    var params = new URLSearchParams({
      action: 'TEMPLATE',
      text: title,
      dates: startStamp + '/' + endStamp,
      details: detailLines.join('\n')
    });

    return 'https://calendar.google.com/calendar/render?' + params.toString();
  }

  global.LedgerCalc = {
    previewFormValues: previewFormValues,
    computeLentMetrics: computeLentMetrics,
    computeBorrowedMetrics: computeBorrowedMetrics,
    computeOverview: computeOverview,
    buildLentInvoiceText: buildLentInvoiceText,
    buildGoogleCalendarURL: buildGoogleCalendarURL
  };
})(window);

