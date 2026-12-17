// CALENDAR CHART & STATS
/** Sets the calendar chart range ('week' or 'month') and re-renders. */
function setChartRange(r){
  S.chartRange = r;
  render();
}

// CALORIE TREND CHART
/** Builds the SVG calorie trend chart for the calendar tab.
 * Supports 'week' (Mon–Sun) and 'month' (1–end of month) ranges.
 * Draws: goal line (green dashed), average line (red), data points, connecting polyline.
 * Points are clickable to pick that day.
 */
function calorieChartHtml(){
  var range = S.chartRange || 'week'; // 'week' (tekući tjedan pon-ned) or 'month' (tekući mjesec 1-dim)
  var g = S.goals;
  var td = today(), tDate = new Date(td + 'T12:00:00');
  
  var days = [];
  var totalC = 0, loggedCount = 0;
  var maxC = Math.max(g.c * 1.3, 3500);

  if (range === 'week') {
    // Tekući tjedan: počinje u ponedjeljak i resetira se svaki tjedan
    var dow = (tDate.getDay() + 6) % 7; // 0 = Ponedjeljak
    var weekStart = new Date(tDate);
    weekStart.setDate(tDate.getDate() - dow);
    var weekLabels = ['Mo','Tu','We','Th','Fr','Sa','Su'];

    for (var wi = 0; wi < 7; wi++) {
      var wd = new Date(weekStart);
      wd.setDate(weekStart.getDate() + wi);
      var wds = wd.toISOString().slice(0, 10);
      var ym = wds.slice(0, 7);
      var mData = S.months[ym] || {};
      var list = mData[wds] || [];
      var rawCal = list.length ? tot(list).c : 0;
      var b = getBurned(wds);
      var cal = S.includeBurned ? Math.max(0, rawCal - b) : rawCal;
      var hasData = rawCal > 0 || (S.includeBurned && b > 0);
      var isFuture = wds > td;

      if (hasData) {
        totalC += cal;
        loggedCount++;
        if (cal * 1.15 > maxC) maxC = cal * 1.15;
      }

      days.push({
        date: wds,
        dayNum: wd.getDate(),
        label: weekLabels[wi],
        cal: cal,
        hasData: hasData,
        isFuture: isFuture
      });
    }
  } else {
    // Tekući mjesec: počinje od 1. u mjesecu do kraja mjeseca
    var y = +S.cal.slice(0, 4), mo = +S.cal.slice(5, 7);
    var dim = new Date(y, mo, 0).getDate();
    var mData = S.months[S.cal] || {};

    for (var d = 1; d <= dim; d++) {
      var ds = S.cal + '-' + (d < 10 ? '0' : '') + d;
      var list = mData[ds] || [];
      var rawCal = list.length ? tot(list).c : 0;
      var b = getBurned(ds);
      var cal = S.includeBurned ? Math.max(0, rawCal - b) : rawCal;
      var hasData = rawCal > 0 || (S.includeBurned && b > 0);
      var isFuture = ds > td;

      if (hasData) {
        totalC += cal;
        loggedCount++;
        if (cal * 1.15 > maxC) maxC = cal * 1.15;
      }

      days.push({
        date: ds,
        dayNum: d,
        label: '' + d,
        cal: cal,
        hasData: hasData,
        isFuture: isFuture
      });
    }
  }

  var numDays = days.length;
  var avg = loggedCount > 0 ? Math.round(totalC / loggedCount) : 0;
  if (avg * 1.15 > maxC) maxC = avg * 1.15;

  var svgW = range === 'week' ? 340 : Math.max(340, numDays * 14 + 50);
  var svgH = 175;
  var padL = 40, padR = 18, padT = 24, padB = 30;
  var chartW = svgW - padL - padR;
  var chartH = svgH - padT - padB;

  function getY(val) {
    if (maxC <= 0) return padT + chartH;
    return padT + chartH * (1 - Math.min(1, val / maxC));
  }

  var goalY = getY(g.c);
  var avgY = avg > 0 ? getY(avg) : null;

  var stepX = numDays > 1 ? chartW / (numDays - 1) : chartW;
  var points = [];
  var activePoints = [];

  days.forEach(function(item, idx){
    var x = padL + idx * stepX;
    var y = getY(item.cal);
    var p = { x: x, y: y, item: item, idx: idx };
    points.push(p);
    if (item.hasData || (!item.isFuture && range === 'week')) {
      activePoints.push(p);
    }
  });

  var linePointsStr = activePoints.map(function(p){ return p.x.toFixed(1) + ',' + p.y.toFixed(1); }).join(' ');

  var dotsSvg = '';
  points.forEach(function(p){
    var isSel = p.item.date === S.view;
    var isToday = p.item.date === today();
    var hasVal = p.item.hasData;
    var col = hasVal ? 'var(--acc)' : 'rgba(20,20,20,0.2)';
    var r = isSel ? 6 : (range === 'week' ? 4.5 : 3);
    
    dotsSvg += '<g class="cpt" onclick="pickDay(&quot;' + p.item.date + '&quot;)" style="cursor:pointer">';
    dotsSvg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + (r + 7) + '" fill="transparent" />';
    
    if (hasVal || !p.item.isFuture) {
      dotsSvg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="' + r + '" fill="' + (isSel ? 'var(--fg)' : col) + '" stroke="var(--card)" stroke-width="2" />';
    } else {
      dotsSvg += '<circle cx="' + p.x.toFixed(1) + '" cy="' + (padT + chartH) + '" r="2" fill="rgba(20,20,20,0.15)" />';
    }
    
    if ((range === 'week' && hasVal) || (isSel && hasVal)) {
      dotsSvg += '<text x="' + p.x.toFixed(1) + '" y="' + (p.y - 8).toFixed(1) + '" font-size="9" font-weight="700" fill="' + (isSel ? 'var(--fg)' : 'var(--acc)') + '" text-anchor="middle">' + Math.round(p.item.cal) + '</text>';
    }
    
    var showLabel = range === 'week' || p.item.dayNum === 1 || p.item.dayNum % 5 === 0 || p.item.dayNum === numDays || isSel;
    if (showLabel) {
      dotsSvg += '<text x="' + p.x.toFixed(1) + '" y="' + (svgH - 8) + '" font-size="9" font-weight="' + (isSel || isToday ? '700' : '500') + '" fill="' + (isSel ? 'var(--fg)' : isToday ? 'var(--acc)' : 'var(--mut)') + '" text-anchor="middle">' + p.item.label + '</text>';
    }
    dotsSvg += '</g>';
  });

  var titleText = S.includeBurned ? 'Net Calorie Trend' : 'Calorie Trend';

  return '<div class="card" style="margin-top:14px;padding:16px 14px 12px">' +
    '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px">' +
      '<div>' +
        '<div style="font-size:11px;font-weight:700;color:var(--mut);text-transform:uppercase;letter-spacing:0.5px">' + titleText + '</div>' +
        '<div style="font-size:20px;font-weight:800;color:var(--fg);margin-top:2px">' +
          avg + ' <small style="font-size:12px;font-weight:600;color:rgba(255,79,31,0.9)">avg kcal</small>' +
        '</div>' +
      '</div>' +
      '<div style="display:flex;background:var(--pill);border-radius:10px;padding:2px">' +
        '<button onclick="setChartRange(&quot;week&quot;)" style="border:0;background:' + (range === 'week' ? 'var(--pill2)' : 'none') + ';color:' + (range === 'week' ? 'var(--fg)' : 'var(--mut)') + ';font-size:12px;font-weight:600;padding:5px 10px;border-radius:8px;cursor:pointer">Week</button>' +
        '<button onclick="setChartRange(&quot;month&quot;)" style="border:0;background:' + (range === 'month' ? 'var(--pill2)' : 'none') + ';color:' + (range === 'month' ? 'var(--fg)' : 'var(--mut)') + ';font-size:12px;font-weight:600;padding:5px 10px;border-radius:8px;cursor:pointer">Month</button>' +
      '</div>' +
    '</div>' +
    '<div style="overflow-x:auto;-webkit-overflow-scrolling:touch">' +
      '<svg width="' + svgW + '" height="' + svgH + '" viewBox="0 0 ' + svgW + ' ' + svgH + '" style="display:block">' +
        '<!-- Zero axis line -->' +
        '<line x1="' + padL + '" y1="' + (padT + chartH) + '" x2="' + (svgW - padR) + '" y2="' + (padT + chartH) + '" stroke="rgba(20,20,20,0.12)" stroke-width="1"/>' +
        '<!-- Green Dashed Line for Daily Limit (Goal) -->' +
        '<line x1="' + padL + '" y1="' + goalY.toFixed(1) + '" x2="' + (svgW - padR) + '" y2="' + goalY.toFixed(1) + '" stroke="var(--acc)" stroke-dasharray="4 4" stroke-width="1.5" opacity="0.8"/>' +
        '<text x="' + (padL - 4) + '" y="' + (goalY + 3).toFixed(1) + '" font-size="9" font-weight="700" fill="var(--acc)" text-anchor="end">' + g.c + '</text>' +
        (avgY !== null ? (
          '<!-- Transparent Red Line for Average -->' +
          '<line x1="' + padL + '" y1="' + avgY.toFixed(1) + '" x2="' + (svgW - padR) + '" y2="' + avgY.toFixed(1) + '" stroke="rgba(255,79,31, 0.55)" stroke-width="2"/>' +
          '<text x="' + (svgW - padR) + '" y="' + (avgY - 4).toFixed(1) + '" font-size="9" font-weight="700" fill="rgba(255,79,31, 0.9)" text-anchor="end">Avg ' + avg + '</text>'
        ) : '') +
        (activePoints.length > 1 ? (
          '<!-- Green Line connecting points (pravci) -->' +
          '<polyline fill="none" stroke="var(--acc)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" points="' + linePointsStr + '"/>'
        ) : '') +
        dotsSvg +
      '</svg>' +
    '</div>' +
  '</div>';
}

// WEEKLY / MONTHLY STATS
/** Builds the statistics cards for the calendar tab:
 * weekly calories (net or food-only) and monthly calories, each with a progress bar
 * toward the target and an over/under indicator.
 */
function statsHtml(){
  var mData = S.months[S.cal] || {}, g = S.goals;
  var td = today(), tDate = new Date(td + 'T12:00:00');
  
  // 1. Mjesečne kalorije i limit (s podrškom za odbijanje potrošenih kalorija)
  var y = +S.cal.slice(0, 4), mo = +S.cal.slice(5, 7);
  var dim = new Date(y, mo, 0).getDate();
  var monthTotal = 0, monthBurned = 0;
  for (var d = 1; d <= dim; d++) {
    var ds = S.cal + '-' + (d < 10 ? '0' : '') + d;
    var dayEaten = mData[ds] ? tot(mData[ds]).c : 0;
    var dayBurned = getBurned(ds);
    monthBurned += dayBurned;
    monthTotal += S.includeBurned ? Math.max(0, dayEaten - dayBurned) : dayEaten;
  }
  var monthTarget = dim * g.c;

  // 2. Tjedne kalorije (Ponedjeljak – Nedjelja)
  var dow = (tDate.getDay() + 6) % 7; // 0 = Ponedjeljak
  var weekStart = new Date(tDate);
  weekStart.setDate(tDate.getDate() - dow);
  
  var weekTotal = 0, weekBurned = 0;
  for (var wi = 0; wi < 7; wi++) {
    var wd = new Date(weekStart);
    wd.setDate(weekStart.getDate() + wi);
    var wds = wd.toISOString().slice(0, 10);
    var wm = wds.slice(0, 7);
    var wData = (S.months[wm] || {})[wds];
    var dayEaten = wData ? tot(wData).c : 0;
    var dayBurned = getBurned(wds);
    weekBurned += dayBurned;
    weekTotal += S.includeBurned ? Math.max(0, dayEaten - dayBurned) : dayEaten;
  }
  var weekTarget = 7 * g.c;

  function sc(label, eaten, target, sublabel){
    var pc = Math.min(100, target ? (eaten / target * 100) : 0);
    var diff = target - eaten, over = diff < 0;
    return '<div class="stat-card">' +
      '<div class="slabel">' + label + '</div>' +
      '<div class="sval">' + Math.round(eaten) + '<small> / ' + Math.round(target) + ' kcal</small></div>' +
      '<div class="starget">' + (over ? '<span style="color:var(--over)">' + Math.round(Math.abs(diff)) + ' over</span>' : '<span>' + Math.round(diff) + ' left</span>') + ' · ' + sublabel + '</div>' +
      '<div class="sbar"><i style="width:' + pc + '%"></i></div>' +
    '</div>';
  }

  var wSub = S.includeBurned && weekBurned > 0 ? ('7-day target · ' + Math.round(weekBurned) + ' burned') : '7-day target';
  var mSub = S.includeBurned && monthBurned > 0 ? (dim + '-day target · ' + Math.round(monthBurned) + ' burned') : (dim + '-day target');
  return '<div class="sec">Statistics' + (S.includeBurned ? ' <span style="font-size:11px;font-weight:400;color:var(--mut)">(Net intake)</span>' : ' <span style="font-size:11px;font-weight:400;color:var(--mut)">(Food only)</span>') + '</div>' +
    '<div class="stats-grid">' +
      sc(S.includeBurned ? 'This week (Net)' : 'This week', weekTotal, weekTarget, wSub) +
      sc(S.includeBurned ? 'This month (Net)' : 'This month', monthTotal, monthTarget, mSub) +
    '</div>';
}
