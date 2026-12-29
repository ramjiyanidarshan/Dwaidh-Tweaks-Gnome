    const MT = await import('resource:///org/gnome/shell/ui/messageTray.js'), MD = await import('resource:///org/gnome/shell/ui/modalDialog.js'), DL = await import('resource:///org/gnome/shell/ui/dialog.js');
    const ext = Main.extensionManager.lookup('macdock@local'); log('extension', ext?.state, ext?.error ?? '');
    const glass = () => ext.stateObj._glass, kinds = () => [...glass()._all.values()].map(g => g.kind).sort().join();
    const ok = (n, c, ...x) => log(c ? 'PASS' : 'FAIL', n, ...(c ? [] : x));
    const w = await win(/glass/i); await wait(1200); w.activate(global.get_current_time()); w.move_resize_frame(true, 980, 60, 900, 620); await wait(700);
    const note = async () => { const s = MT.getSystemSource(); const n = new MT.Notification({source: s, title: 'Asha sent a photo', body: 'Here is the view from the hill this morning. Shall we go again on Sunday?', iconName: 'user-available', urgency: MT.Urgency.CRITICAL}); n.addAction('Reply', () => {}); n.addAction('Open', () => {}); s.addNotification(n); await wait(900); return n; };
    ok('start-up notification', !Main.messageTray._banner || kinds().includes('note')); Main.messageTray._notification?.destroy(); await wait(700);
    let n = await note(); await shot('note'); ok('notification has glass', kinds().includes('note'), kinds());
    const g = [...glass()._all.values()].find(x => x.kind === 'note'), a = g._target.get_transformed_position(), b = g.actor.get_transformed_position();
    ok('glass sits exactly under it', a.every((v, i) => Math.abs(v - b[i]) < 1) && g._target.width === g.actor.allocation.get_width() && g._target.height === g.actor.allocation.get_height(), a, b, g._target.height, g.actor.allocation.get_height());
    const h = g._target.height; g._target.expand(false); await wait(700); const h2 = g._target.height; await shot('expanded'); ok('grows with the banner', h2 >= h && g.actor.allocation.get_height() === h2, h, h2, g.actor.allocation.get_height()); g._target.unexpand(false); await wait(600); ok('shrinks again', g._target.height < h2 && g.actor.allocation.get_height() === g._target.height, h2, g._target.height, g.actor.allocation.get_height());
    n.destroy(); await wait(700); ok('glass goes with it', !kinds().includes('note'), kinds());
    Main.osdWindowManager.showAll(new Gio.ThemedIcon({name: 'audio-volume-high-symbolic'}), 'Speakers', 0.6, 1); await wait(500); await shot('osd'); ok('volume popup', kinds().includes('osd'), kinds());
    Main.osdWindowManager.hideAll?.();
    const d = new MD.ModalDialog({destroyOnClose: true}); d.contentLayout.add_child(new DL.MessageDialogContent({title: 'Shut Down', description: 'The system will shut down automatically in 60 seconds.'}));
    d.setButtons([{label: 'Cancel', action: () => d.close(), key: Clutter.KEY_Escape}, {label: 'Shut Down', action: () => {}, default: true}]); d.open(); await wait(700); await shot('dialog');
    ok('system dialog', kinds().includes('dialog'), kinds()); d.close(); await wait(500); ok('dialog glass goes', !kinds().includes('dialog'), kinds());
    Main.openRunDialog(); await wait(700); await shot('run'); await key(Clutter.KEY_Escape); await wait(400);
    for (const [i, name] of [[1, 'alert'], [2, 'about'], [3, 'windows']]) { GLib.file_set_contents(`${O}/step`, `${i}`); if (i < 3) for (let j = 0; j < 40; j++) { await wait(200); try { if (new TextDecoder().decode(GLib.file_get_contents(`${O}/ready`)[1]) === `${i}`) break; } catch { } } await wait(i < 3 ? 1000 + 1500 * (i - 1) : 300); if (i === 3) for (let j = 0; j < 50 && kinds().split('window').length < 3; j++) await wait(250);
        if (i === 3) { let x = 200; for (const v of global.get_window_actors().map(q => q.meta_window)) if (v !== w && /glass|gtk3/i.test(v.get_wm_class() ?? '')) { v.move_frame(true, x += 420, 300); log('window', v.get_wm_class(), v.window_type, v.resizeable, v.get_frame_rect().width, v.get_frame_rect().height); } await wait(700); }
        await shot(name); }
    ok('dialog windows', kinds().split('window').length - 1 === 2, kinds());
    const file = Gio.File.new_for_path(GLib.get_user_config_dir() + '/desktop-redesign/settings.json'); const set = async o => { file.replace_contents(JSON.stringify(o), null, false, 0, null); await wait(700); };
    n = await note(); await set({glass: false}); ok('turns off', !glass()); await shot('off'); await set({glass: true, glassTint: 30}); await wait(200); ok('turns on again', !!glass() && kinds().includes('window'), kinds()); n.destroy();
    log('done');
}}
