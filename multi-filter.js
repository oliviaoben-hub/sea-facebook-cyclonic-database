/* =========================================================
   Multi-pick filters, shared by the wall view and the cyclone view.

   Lets each dropdown (tags, labels, collections) hold several choices
   at once. Picking "fashion" and then "city" shows only images that
   have BOTH: the places where the two overlap.

   - Each choice appears as a blue chip above the controls; click its ×
     to remove it. Picking a ticked (✓) choice again also removes it.
   - app.js and cyclone.js read the choices with MultiPick.values(menu).
   ========================================================= */

const MultiPick = (() => {
  const menus = [];
  let row = null;                       // the row of chips above the controls

  function setup(menu) {
    menu.picked = [];
    menu.dataset.placeholder = menu.options[0] ? menu.options[0].textContent : '';
    menus.push(menu);

    // Runs before the page's own 'change' code, so that code sees the new picks
    menu.addEventListener('change', () => {
      const v = menu.value;
      if (!v) return;
      if (menu.picked.includes(v)) menu.picked = menu.picked.filter(p => p !== v);   // pick again = remove
      else menu.picked.push(v);
      menu.value = '';                  // the menu goes back to "All tags", ready for another pick
      render();
    });

    if (!row) {
      const controls = menu.closest('.controls');
      row = document.createElement('div');
      row.className = 'controls-row picked-row';
      row.hidden = true;
      controls.prepend(row);
    }
  }

  function render() {
    row.innerHTML = '';
    let total = 0;
    menus.forEach(menu => {
      const noun = menu.dataset.placeholder.replace(/^All\s+/i, '');   // "All tags" -> "tags"
      menu.options[0].textContent = menu.picked.length
        ? `${menu.picked.length} ${noun} picked: add more`
        : menu.dataset.placeholder;
      // tick the picked choices in the menu
      [...menu.options].slice(1).forEach(o => {
        o.textContent = (menu.picked.includes(o.value) ? '✓ ' : '') + o.value;
      });
      menu.picked.forEach(value => {
        total++;
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'picked-chip';
        chip.setAttribute('aria-label', `Remove ${value}`);
        chip.innerHTML = '<span></span><b aria-hidden="true">×</b>';
        chip.firstChild.textContent = value;
        chip.addEventListener('click', () => {
          menu.picked = menu.picked.filter(p => p !== value);
          render();
          menu.dispatchEvent(new Event('change'));   // tells the page to filter again
        });
        row.appendChild(chip);
      });
    });
    if (total > 1) {
      const clear = document.createElement('button');
      clear.type = 'button';
      clear.className = 'picked-clear';
      clear.textContent = 'Clear all';
      clear.addEventListener('click', () => {
        menus.forEach(m => { m.picked = []; });
        render();
        menus[0].dispatchEvent(new Event('change'));
      });
      row.appendChild(clear);
    }
    row.hidden = total === 0;
  }

  return {
    setup,
    values: menu => menu.picked || [],
    // add a choice from elsewhere (e.g. clicking a tag in the pop-up)
    add(menu, value) {
      if (value && !menu.picked.includes(value)) menu.picked.push(value);
      render();
    },
    clear() { menus.forEach(m => { m.picked = []; }); if (row) render(); }
  };
})();
