/* WASP project page: result tables and BibTeX copy. */
(function () {
  "use strict";
  var D = window.WASP_TABLES;

  function cellHTML(c, cls, withCI) {
    var k = (c.s === "b" ? " b" : c.s === "s" ? " s" : "") + (cls ? " " + cls : "");
    var h = '<span class="v">' + c.v + "</span>";
    if (withCI && c.ci) h += '<span class="ci">±' + c.ci + "</span>";
    if (c.sig) h += '<span class="sig ' + c.sig + '">' + (c.sig === "hi" ? "‡" : "†") + "</span>";
    return '<td class="' + k.trim() + '">' + h + "</td>";
  }

  /* ----- static: full per-task table ----- */
  function staticHead() {
    var cols = D.static_cols, h = "<thead><tr class=\"grp\">";
    h += '<th colspan="2"></th><th class="g" colspan="4">Context-based</th><th class="g" colspan="2">PEFT-based</th><th class="g" colspan="3">Hypernetwork-based</th></tr><tr>';
    h += '<th class="l">Task</th><th class="l">Metric</th>';
    cols.forEach(function (c, i) { h += '<th' + (i === cols.length - 1 ? ' class="ours"' : "") + ">" + c + "</th>"; });
    return h + "</tr></thead>";
  }
  function renderStatic(split) {
    var rows = D[split], n = D.static_cols.length;
    var f = staticHead() + "<tbody>";
    rows.forEach(function (r, i) {
      var first = i === 0 || rows[i - 1].task !== r.task;
      f += '<tr class="' + (r.task.indexOf("Avg.") === 0 ? "avg" : "") + (first && r.task.indexOf("Avg. classification") === 0 ? " sep" : "") + '">';
      if (first) f += '<td class="l task" rowspan="2">' + r.task + "</td>";
      f += '<td class="l metric">' + r.metric + "</td>";
      r.cells.forEach(function (c, j) { f += cellHTML(c, j === n - 1 ? "ours" : ""); });
      f += "</tr>";
    });
    document.getElementById("tbl-static-full").innerHTML = f + "</tbody>";
  }
  var tabs = document.querySelectorAll(".tab[data-split]");
  Array.prototype.forEach.call(tabs, function (b) {
    b.addEventListener("click", function () {
      Array.prototype.forEach.call(tabs, function (x) {
        var on = x === b;
        x.classList.toggle("on", on);
        x.setAttribute("aria-pressed", on ? "true" : "false");
      });
      renderStatic(b.getAttribute("data-split"));
    });
  });
  if (D) renderStatic("random");

  /* ----- continual table ----- */
  function renderCont() {
    var cols = D.cont_cols, n = cols.length, rows = D.continual;
    var h = '<thead><tr><th class="l">Dataset</th><th class="l">Metric</th>';
    cols.forEach(function (c, i) { h += "<th" + (i === n - 1 ? ' class="ours"' : "") + ">" + c + "</th>"; });
    h += "</tr></thead><tbody>";
    rows.forEach(function (r, i) {
      var first = i === 0 || rows[i - 1].ds !== r.ds;
      h += '<tr class="' + (first && i > 0 ? "sep" : "") + '">';
      if (first) h += '<td class="l task" rowspan="4">' + r.ds + "</td>";
      h += '<td class="l metric">' + r.metric + " ↑</td>";
      r.cells.forEach(function (c, j) { h += cellHTML(c, j === n - 1 ? "ours" : "", true); });
      h += "</tr>";
    });
    document.getElementById("tbl-cont").innerHTML = h + "</tbody>";
  }
  if (D) renderCont();

  /* ----- copy BibTeX ----- */
  var cb = document.getElementById("copy-bib");
  if (cb) {
    cb.addEventListener("click", function () {
      var s = document.getElementById("bib-text").textContent;
      var done = function () { cb.textContent = "Copied"; setTimeout(function () { cb.textContent = "Copy"; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(s).then(done, function () {});
      else {
        var r = document.createRange(); r.selectNodeContents(document.getElementById("bib-text"));
        var sel = window.getSelection(); sel.removeAllRanges(); sel.addRange(r);
        try { document.execCommand("copy"); done(); } catch (e) { /* user can copy manually */ }
      }
    });
  }
})();
