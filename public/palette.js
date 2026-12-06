// Player symbols and colours. Shared by the server (for first-come-first-served checks)
// and the pages (for drawing). Each symbol is drawn on a 24×24 grid:
//   fill="currentColor"-style shapes use the badge's ink colour,
//   class="cut" shapes are holes in the badge colour,
//   class="st" shapes are strokes.
(function (root) {
  const SYMBOLS = {
    star: '<polygon points="12,1.8 14.9,8.5 22.2,9.2 16.7,14.1 18.3,21.3 12,17.6 5.7,21.3 7.3,14.1 1.8,9.2 9.1,8.5"/>',
    heart: '<path d="M12 21.5S3.2 15.8 3.2 9.6A4.8 4.8 0 0 1 12 6.9a4.8 4.8 0 0 1 8.8 2.7c0 6.2-8.8 11.9-8.8 11.9z"/>',
    bolt: '<polygon points="13.5,1.5 3.8,14 11,14 9.5,22.5 20.2,9 12.8,9"/>',
    moon: '<path d="M15.5 2.5a9.8 9.8 0 1 0 6 15.6A8 8 0 0 1 15.5 2.5z"/>',
    sun: '<circle cx="12" cy="12" r="4.6"/><g class="st" stroke-width="2.4" stroke-linecap="round"><line x1="12" y1="1.8" x2="12" y2="4.2"/><line x1="12" y1="19.8" x2="12" y2="22.2"/><line x1="1.8" y1="12" x2="4.2" y2="12"/><line x1="19.8" y1="12" x2="22.2" y2="12"/><line x1="4.8" y1="4.8" x2="6.5" y2="6.5"/><line x1="17.5" y1="17.5" x2="19.2" y2="19.2"/><line x1="4.8" y1="19.2" x2="6.5" y2="17.5"/><line x1="17.5" y1="6.5" x2="19.2" y2="4.8"/></g>',
    note: '<path d="M9.2 18.3a3.2 3.2 0 1 1-2.2-3V4.4l12-2.4v13.3a3.2 3.2 0 1 1-2.2-3V6.6l-7.6 1.5z"/>',
    crown: '<path d="M2.5 7.5l5 4.2L12 3.5l4.5 8.2 5-4.2-2.2 11.5H4.7z"/><rect x="4.7" y="20" width="14.6" height="2.2"/>',
    diamond: '<polygon points="12,1.5 21.5,12 12,22.5 2.5,12"/>',
    spade: '<path d="M12 1.8C8.3 6.6 2.8 9.4 2.8 14.1a4.4 4.4 0 0 0 7.6 3L9 22.2h6l-1.4-5.1a4.4 4.4 0 0 0 7.6-3c0-4.7-5.5-7.5-9.2-12.3z"/>',
    club: '<circle cx="12" cy="6.6" r="4.4"/><circle cx="6.6" cy="13.4" r="4.4"/><circle cx="17.4" cy="13.4" r="4.4"/><polygon points="10.6,12 13.4,12 15.2,22.2 8.8,22.2"/>',
    flower: '<circle cx="12" cy="6.2" r="3.9"/><circle cx="17.5" cy="10.2" r="3.9"/><circle cx="15.4" cy="16.8" r="3.9"/><circle cx="8.6" cy="16.8" r="3.9"/><circle cx="6.5" cy="10.2" r="3.9"/><circle class="cut" cx="12" cy="11.8" r="2.4"/>',
    smile: '<circle cx="12" cy="12" r="10.2"/><circle class="cut" cx="8.6" cy="9.4" r="1.5"/><circle class="cut" cx="15.4" cy="9.4" r="1.5"/><path class="cut" d="M7 13.2h10a5 5 0 0 1-10 0z"/>',
    cassette: '<rect x="1.5" y="4.5" width="21" height="15" rx="1.8"/><circle class="cut" cx="8" cy="11" r="2.3"/><circle class="cut" cx="16" cy="11" r="2.3"/><path class="cut" d="M6.5 19.5l1.5-3.6h8l1.5 3.6z"/>',
    tv: '<g class="st" stroke-width="2" stroke-linecap="round"><line x1="8" y1="2" x2="12" y2="6"/><line x1="16" y1="2" x2="12" y2="6"/></g><rect x="1.8" y="6" width="20.4" height="14.5" rx="2"/><rect class="cut" x="4.2" y="8.4" width="11.6" height="9.7" rx="1.2"/><circle class="cut" cx="19" cy="10.4" r="1.2"/><circle class="cut" cx="19" cy="14.4" r="1.2"/>',
    flame: '<path d="M12.6 1.6c.6 4.2 6.6 6.4 6.6 12.6a7.2 7.2 0 0 1-14.4 0c0-3.4 1.7-5.3 3.5-6.9 0 2.3 1 3.6 2.4 3.9-.6-3.4.2-6.6 1.9-9.6z"/>',
    snowflake: '<g class="st" stroke-width="2.2" stroke-linecap="round"><line x1="12" y1="1.8" x2="12" y2="22.2"/><line x1="3.2" y1="6.9" x2="20.8" y2="17.1"/><line x1="3.2" y1="17.1" x2="20.8" y2="6.9"/><polyline points="9,3.8 12,6.6 15,3.8"/><polyline points="9,20.2 12,17.4 15,20.2"/><polyline points="3.4,10.4 7.4,9.6 6.1,5.7"/><polyline points="20.6,13.6 16.6,14.4 17.9,18.3"/><polyline points="3.4,13.6 7.4,14.4 6.1,18.3"/><polyline points="20.6,10.4 16.6,9.6 17.9,5.7"/></g>',
    eye: '<path d="M1.5 12S5.6 4.8 12 4.8 22.5 12 22.5 12 18.4 19.2 12 19.2 1.5 12 1.5 12z"/><circle class="cut" cx="12" cy="12" r="4.4"/><circle cx="12" cy="12" r="2"/>',
    cherry: '<g class="st" stroke-width="1.8" stroke-linecap="round"><path d="M7 14C8 8.5 11.5 4.8 16.5 2.5"/><path d="M17 13c-.6-4.4-.4-7.7-.5-10.5"/></g><circle cx="7" cy="17.6" r="4.4"/><circle cx="17" cy="16.6" r="4.4"/>',
    anchor: '<g class="st" stroke-width="2.3" stroke-linecap="round"><circle cx="12" cy="4.6" r="2.4"/><line x1="12" y1="7" x2="12" y2="21.5"/><line x1="7.5" y1="10.2" x2="16.5" y2="10.2"/><path d="M3.5 13.5a8.5 8.5 0 0 0 17 0"/></g>',
    ghost: '<path d="M4.5 22V11a7.5 7.5 0 0 1 15 0v11l-2.5-2.2-2.5 2.2-2.5-2.2L9.5 22 7 19.8z"/><circle class="cut" cx="9.3" cy="10.6" r="1.7"/><circle class="cut" cx="14.7" cy="10.6" r="1.7"/>',
    tree: '<polygon points="12,1.5 18.5,9.5 15.3,9.5 20.5,17 3.5,17 8.7,9.5 5.5,9.5"/><rect x="10.3" y="17" width="3.4" height="5"/>',
    dice: '<rect x="2.5" y="2.5" width="19" height="19" rx="3.5"/><circle class="cut" cx="7.6" cy="7.6" r="1.8"/><circle class="cut" cx="12" cy="12" r="1.8"/><circle class="cut" cx="16.4" cy="16.4" r="1.8"/><circle class="cut" cx="16.4" cy="7.6" r="1.8"/><circle class="cut" cx="7.6" cy="16.4" r="1.8"/>',
    cat: '<path d="M12 21.5c-5 0-8.5-3-8.5-7.5V2.8l5 3.8a9.6 9.6 0 0 1 7 0l5-3.8V14c0 4.5-3.5 7.5-8.5 7.5z"/><circle class="cut" cx="8.8" cy="12.8" r="1.5"/><circle class="cut" cx="15.2" cy="12.8" r="1.5"/><path class="cut" d="M10.6 16h2.8L12 17.7z"/>',
    mushroom: '<path d="M1.8 12.4a10.2 10.2 0 0 1 20.4 0z"/><rect x="8.4" y="13.8" width="7.2" height="8.2" rx="2"/><circle class="cut" cx="8" cy="8.4" r="1.7"/><circle class="cut" cx="14.6" cy="6.6" r="1.5"/><circle class="cut" cx="17.2" cy="10.4" r="1.1"/>',
    planet: '<circle cx="12" cy="12" r="6.6"/><ellipse class="cs" cx="12" cy="12" rx="10.6" ry="3.4" transform="rotate(-22 12 12)" stroke-width="3.4"/><ellipse class="st" cx="12" cy="12" rx="10.6" ry="3.4" transform="rotate(-22 12 12)" stroke-width="1.6"/>',
    rocket: '<path d="M12 1.5c3.6 2.6 5.2 6.6 5.2 11.2V17H6.8v-4.3c0-4.6 1.6-8.6 5.2-11.2z"/><circle class="cut" cx="12" cy="9" r="2.1"/><path d="M6.6 12.2L3 16.2v4.4l3.6-2.4zM17.4 12.2l3.6 4v4.4l-3.6-2.4zM9.4 18.4h5.2L12 23z"/>',
    cactus: '<path d="M10 21V4.3a2 2 0 0 1 4 0V21z"/><path d="M10 14.4H7.4A2.4 2.4 0 0 1 5 12V7.6a1.5 1.5 0 0 1 3 0v3.8h2zM14 11.8h2V6.4a1.5 1.5 0 0 1 3 0v5a3.4 3.4 0 0 1-3.4 3.4H14z"/><rect x="5.5" y="20" width="13" height="2.4" rx="1.2"/>',
    pizza: '<path d="M12 22.6L2.4 4.6Q12 0 21.6 4.6z"/><path class="cs" d="M3.6 6.9Q12 2.6 20.4 6.9" stroke-width="1.3"/><circle class="cut" cx="9.6" cy="9" r="1.7"/><circle class="cut" cx="14.6" cy="10.2" r="1.5"/><circle class="cut" cx="11.8" cy="14.8" r="1.4"/>',
  };

  // 20 colours, chosen to stay distinct from each other and readable on the blue screen.
  const COLORS = [
    ['#ff4d4d', 'Red'], ['#ff8a66', 'Coral'], ['#ff9f1c', 'Orange'], ['#ffc233', 'Amber'], ['#ffe94d', 'Yellow'],
    ['#c6f24e', 'Lime'], ['#5ee05e', 'Green'], ['#4dffb0', 'Mint'], ['#2ed3c0', 'Teal'], ['#5ce1ff', 'Cyan'],
    ['#66a8ff', 'Sky'], ['#9db0ff', 'Periwinkle'], ['#9466ff', 'Violet'], ['#d77bff', 'Purple'], ['#ff5fd2', 'Magenta'],
    ['#ff8fc8', 'Pink'], ['#ff6b9d', 'Rose'], ['#f2f3ff', 'White'], ['#b8bcc8', 'Silver'], ['#e0b483', 'Tan'],
  ];

  const palette = { SYMBOLS, SYMBOL_IDS: Object.keys(SYMBOLS), COLORS, COLOR_VALUES: COLORS.map((c) => c[0]) };
  if (typeof module !== 'undefined' && module.exports) module.exports = palette;
  else root.PALETTE = palette;
})(typeof window !== 'undefined' ? window : globalThis);
