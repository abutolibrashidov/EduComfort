import { useEffect } from 'react';

/*
 * No table is ever wider than its box: a table that fits stays a table, one that doesn't
 * (every table on a phone, a wide one on a tablet or in a narrow dialog) is shown as a stack of cards
 * instead of being cut off at the card edge or needing sideways scrolling.
 *
 * This hook only labels the DOM; the look lives in styles/responsive.css ([data-pn-cards="on"]):
 *   - each body cell gets data-label = its column title, shown as "Label  value" in the card
 *   - the first real column (usually the name) becomes the card title (data-pn-cell="title")
 *   - the actions column is pinned to the bottom of the card (data-pn-cell="actions")
 *   - wide date grids (attendance, gradebook) become a grid of small tiles (data-pn-grid)
 * Everything is written as data- attributes, never classes: React rewrites a cell's className
 * whenever the row re-renders (a mark is picked, a row is hovered), which used to wipe the labels
 * so later cards lost their title. React leaves attributes it doesn't own alone.
 * A table can opt out with className="pn-table-keep" on it or any ancestor.
 */

const PHONE = '(max-width: 767px)';
const SELECTION = '\u0000selection';
const INDEX_LABEL = /^(#|№|n|id|o['‘’`]?rin|место|ранг|rank|t\/r|т\/р)$/i;
const ACTION_LABEL = /(amal|harakat|action|действ|операц|boshqar)/i;

const textOf = (el) => (el?.textContent || '').replace(/\s+/g, ' ').trim();

// Leaf column titles by column index, following colSpan/rowSpan of grouped headers
function headerLabels(thead) {
    const grid = [];
    [...thead.querySelectorAll(':scope > tr')].forEach((tr, r) => {
        grid[r] = grid[r] || [];
        let c = 0;
        for (const th of tr.children) {
            while (grid[r][c] !== undefined) c += 1;
            const cs = Number(th.getAttribute('colspan')) || 1;
            const rs = Number(th.getAttribute('rowspan')) || 1;
            const label = th.classList.contains('ant-table-selection-column')
                ? SELECTION
                : textOf(th.querySelector('.ant-table-column-title') || th);
            for (let i = 0; i < rs; i += 1) {
                grid[r + i] = grid[r + i] || [];
                for (let j = 0; j < cs; j += 1) grid[r + i][c + j] = label;
            }
            c += cs;
        }
    });
    return grid[grid.length - 1] || [];
}

// Cells of a body row keyed by the column index they start at
function cellsByColumn(tr) {
    const out = [];
    let c = 0;
    for (const td of tr.children) {
        out.push([c, td]);
        c += Number(td.getAttribute('colspan')) || 1;
    }
    return out;
}

function labelTable(wrapper) {
    if (wrapper.closest('.pn-table-keep')) {
        delete wrapper.dataset.pnCards;
        delete wrapper.dataset.pnGrid;
        return;
    }
    const thead = wrapper.querySelector('.ant-table-thead');
    const tbody = wrapper.querySelector('.ant-table-tbody');
    if (!thead || !tbody) return;
    const labels = headerLabels(thead);
    const rows = [...tbody.querySelectorAll(':scope > tr.ant-table-row')];

    // Title column: the first column that holds a name-like value (not a checkbox, index or action buttons)
    const sample = rows[0] ? new Map(cellsByColumn(rows[0])) : new Map();
    let title = -1;
    for (let c = 0; c < labels.length; c += 1) {
        const label = labels[c] || '';
        const cell = sample.get(c);
        if (label === SELECTION || INDEX_LABEL.test(label.replace(/\s/g, '')) || ACTION_LABEL.test(label)) continue;
        if (cell && (cell.classList.contains('ant-table-row-expand-icon-cell') || cell.classList.contains('ant-table-selection-column'))) continue;
        const text = textOf(cell);
        if (cell && (!text || /^[\d\s.,:%+-]+$/.test(text)) && cell.querySelector('.ant-btn')) continue;
        title = c;
        break;
    }

    // Date / weekday / numbered columns (attendance and score grids) read better as a grid of tiles
    // than as a long list; ordinary tables (Summa, Usul, Sana ...) stay a list
    const data = labels.filter((l, i) => l !== SELECTION && i !== title);
    const gridLike = data.filter((l) => /^\d/.test(l) || /^(du|se|ch|pa|ju|sh|ya|mon|tue|wed|thu|fri|sat|sun|пн|вт|ср|чт|пт|сб|вс)\.?$/i.test(l)).length;
    const grid = data.length >= 6 && gridLike >= data.length * 0.6;

    if (grid) wrapper.dataset.pnGrid = ''; else delete wrapper.dataset.pnGrid;

    rows.forEach((tr) => {
        for (const [c, td] of cellsByColumn(tr)) {
            const label = labels[c];
            const isSel = label === SELECTION || td.classList.contains('ant-table-selection-column');
            const isActions = !isSel && (ACTION_LABEL.test(label || '') || (!label && !!td.querySelector('.ant-btn')));
            const value = isSel ? '' : (label || '');
            if (td.dataset.label !== value) td.dataset.label = value;
            const role = isSel ? 'select' : c === title ? 'title' : isActions ? 'actions' : '';
            if (role) { if (td.dataset.pnCell !== role) td.dataset.pnCell = role; } else if (td.dataset.pnCell) delete td.dataset.pnCell;
        }
    });
    decideMode(wrapper);
}

// Cards on phones always; elsewhere only while the table is wider than its box.
// The table's own width is remembered so it switches back once there is room again.
function decideMode(wrapper) {
    const width = wrapper.clientWidth;
    if (!width) return; // hidden (inactive tab, closed dialog): decide when it shows
    const on = wrapper.dataset.pnCards === 'on';
    let next;
    if (window.matchMedia(PHONE).matches) {
        next = true;
    } else if (on) {
        next = Number(wrapper.dataset.tableWidth || 0) > width + 1;
    } else {
        const box = wrapper.querySelector('.ant-table-content, .ant-table-body');
        const natural = box ? box.scrollWidth : 0;
        next = !!box && natural > box.clientWidth + 1;
        if (next) wrapper.dataset.tableWidth = String(natural);
    }
    if (next !== on) wrapper.dataset.pnCards = next ? 'on' : 'off';
}

export default function useResponsiveTables() {
    useEffect(() => {
        if (typeof MutationObserver === 'undefined') return undefined;
        let frame = 0;
        const sized = new WeakSet();
        // Re-decide when a table's box changes size (window resize, sidebar collapse, tab switch)
        const resizer = typeof ResizeObserver !== 'undefined'
            ? new ResizeObserver((entries) => entries.forEach((e) => { try { decideMode(e.target); } catch { /* keep layout */ } }))
            : null;
        const run = () => {
            frame = 0;
            document.querySelectorAll('.ant-table-wrapper').forEach((w) => {
                try { labelTable(w); } catch { /* a malformed table keeps its normal layout */ }
                if (resizer && !sized.has(w)) { sized.add(w); resizer.observe(w); }
            });
        };
        const schedule = () => { if (!frame) frame = requestAnimationFrame(run); };
        schedule();
        // Only structure changes: our own attribute writes don't retrigger it
        const observer = new MutationObserver(schedule);
        observer.observe(document.body, { childList: true, subtree: true, characterData: true });
        const phone = window.matchMedia(PHONE);
        phone.addEventListener?.('change', schedule);
        return () => {
            observer.disconnect();
            resizer?.disconnect();
            phone.removeEventListener?.('change', schedule);
            if (frame) cancelAnimationFrame(frame);
        };
    }, []);
}
