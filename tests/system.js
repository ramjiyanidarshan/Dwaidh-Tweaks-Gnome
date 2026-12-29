    const ext = Main.extensionManager.lookup('macdock@local'); for (let i = 0; i < 50 && ext?.state !== 1; i++) await wait(100); log('extension', ext?.state, ext?.error ?? '');
    const ok = (n, c, ...x) => log(c ? 'PASS' : 'FAIL', n, ...(c ? [] : x)), W = () => ext.stateObj._widgets.widgets, {cpu, memory, graphics} = W(), bt = () => W().bluetooth;
    const at = `file://${ext.path}`, sys = await import(`${at}/widget-system.js`), blue = await import(`${at}/widget-bluetooth.js`);
    const put = async o => { GLib.file_set_contents(`${O}/../bt`, JSON.stringify(o)); await wait(900); };
    // known numbers in, known shares out
    const l = sys.loads(sys.parseStat('cpu  100 0 100 700 100 0 0 0 0 0\ncpu0 0 0 0 100 0 0 0 0 0 0'), sys.parseStat('cpu  130 0 120 740 110 0 0 0 0 0\ncpu0 100 0 0 100 0 0 0 0 0 0\nintr 5'));
    ok('processor sums', l.length === 2 && l[0] === 0.5 && l[1] === 1, l.join());
    const m = sys.parseMemory('MemTotal: 8000 kB\nMemFree: 1 kB\nMemAvailable: 6000 kB\nSwapTotal: 4000 kB\nSwapFree: 1000 kB'); ok('memory sums', m.used === 2048000 && m.swapUsed === 3072000, JSON.stringify(m));
    // nothing overlaps
    const all = Object.entries(W()).map(([n, w]) => [n, w.actor.x, w.actor.y, ...w.actor.get_size()]), hit = [];
    for (const a of all) for (const b of all) if (a[0] < b[0] && a[1] < b[1] + b[3] && b[1] < a[1] + a[3] && a[2] < b[2] + b[4] && b[2] < a[2] + a[4]) hit.push(`${a[0]}/${b[0]}`);
    log('places', all.map(a => `${a[0]} ${a.slice(1).map(Math.round)}`).join(' | ')); ok('no overlap', !hit.length, hit.join());
    ok('all on screen', all.every(a => a[1] >= 0 && a[2] >= 0 && a[1] + a[3] <= 1920 && a[2] + a[4] <= 1080));
    for (let i = 0; i < 40 && cpu.history.length < 2; i++) await wait(250); ok('CPU measured', cpu.history.length >= 2 && cpu.load > 0 && cpu.load <= 1 && cpu.cores.length === GLib.get_num_processors(), cpu.history.length, cpu.load);
    log('shows', cpu._big.text, cpu._side.text, '|', memory._big.text, memory._used.text, memory._swap.text, '|', graphics.rows.map(r => `${r.name.text} ${r.value.text}`).join(', '));
    ok('graphics measured', graphics.rows.length === 3 && typeof graphics.rows[1].share === 'number' && graphics.rows[2].value.text !== '–');
    const inner = Object.values({cpu, memory, graphics}).every(w => w.actor.get_preferred_height(-1)[1] <= w.actor.height); ok('content fits', inner);
    const dev = (Alias, Icon, Class, Battery, Connected = true) => ({Alias, Icon, Class, Connected, ...(Battery === undefined ? {} : {Battery})});
    const names = () => bt().devices.map(d => `${d.name}/${d.type}/${d.battery}`).join(', ');
    ok('starts empty', bt().devices.length === 0 && bt()._on); await shot('none');
    const one = {'01': dev('Studio Headset', 'audio-headset', 0x240404, 90)}; await put({powered: true, devices: one}); ok('headset appears', names() === 'Studio Headset/Headset/90', names()); await shot('one');
    one['01'].Battery = 15; await put({powered: true, devices: one}); ok('battery updates', names() === 'Studio Headset/Headset/15', names()); await shot('low');
    const three = {'01': dev('Galaxy Buds2 Pro', 'audio-headset', 0x240404, 72), '02': dev('MX Master 3', 'input-mouse', 0x2580, 18), '03': dev('Keychron K2 Wireless Keyboard', 'input-keyboard', 0x2540)}; await put({powered: true, devices: three});
    ok('three types', names() === 'Galaxy Buds2 Pro/Earbuds/72, Keychron K2 Wireless Keyboard/Keyboard/null, MX Master 3/Mouse/18', names()); await shot('three');
    const many = {'04': dev('Watch', '', 0x704, 55), '05': dev('Controller', 'input-gaming', 0x2508, 40), '06': dev('My Phone', 'phone', 0x5a020c, 88), '07': dev('Speaker', 'audio-card', 0x240414, 100), '08': dev('Old Mouse', 'input-mouse', 0x2580, 50, false)}; await put({powered: true, devices: many});
    ok('many types, disconnected hidden', names() === 'Controller/Controller/40, My Phone/Phone/88, Speaker/Speaker/100, Watch/Watch/55', names()); await shot('many');
    ok('type names', blue.describe(32, 'AirPods Max')[0] === 'Headset' && ['AirPods Pro', 'Galaxy Buds2 Pro', 'OnePlus Buds', 'Soundcore Earbuds', 'FreeBuds 5', 'Airdopes 141'].every(n => blue.describe(32, n)[0] === 'Earbuds') && blue.describe(32, 'Rosebud')[0] === 'Headset' , blue.describe(32, 'Rosebud')[0]);
    await put({powered: false, devices: many}); ok('Bluetooth off', !bt()._on && !bt().devices.length); await shot('off');
    // paused while the overview hides the widgets
    Main.overview.show(); await wait(600); const n = cpu._last.at; await wait(2600); ok('pauses out of sight', cpu._last.at === n); Main.overview.hide(); await wait(2600); ok('continues after', cpu._last.at > n);
    // switching a widget off and on
    const f = Gio.File.new_for_path(GLib.get_user_config_dir() + '/desktop-redesign/settings.json'), old = GLib.file_test(f.get_path(), 4) ? JSON.parse(new TextDecoder().decode(f.load_contents(null)[1])) : {};
    f.replace_contents(JSON.stringify({...old, showCpu: false, showBluetooth: false}), null, false, 0, null); await wait(900); ok('switches off', !W().cpu && !bt() && W().memory);
    f.replace_contents(JSON.stringify(old), null, false, 0, null); await wait(900); ok('switches on', W().cpu && bt());
    const before = [W().cpu.actor.x, W().cpu.actor.y], g = W().graphics.actor; mv(g.x + 60, g.y + 60); await wait(150); ptr.notify_button(now(), 1, 1); await wait(80); mv(g.x + 90, g.y + 110); await wait(80); mv(1500, 800); await wait(150); ptr.notify_button(now(), 1, 0); await wait(300);
    const saved = JSON.parse(new TextDecoder().decode(GLib.file_get_contents(GLib.get_user_config_dir() + '/desktop-redesign/positions.json')[1])); ok('drag saves the whole block', ['cpu', 'memory', 'graphics', 'bluetooth'].every(k => saved[k]) && g.x > 1300 && W().cpu.actor.x === before[0] && W().cpu.actor.y === before[1], JSON.stringify(saved), g.x);
    log('done');
}}
