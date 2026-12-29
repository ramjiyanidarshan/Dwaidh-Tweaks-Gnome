    await wait(500); Main.overview.hide();
    const w = await win(/nautilus/i); await wait(1500);
    w.activate(global.get_current_time()); w.move_resize_frame(true, 300, 120, 1100, 720); await wait(1200);
    const f = w.get_frame_rect();
    mv(f.x + 700, f.y + 690); await click(); await key(Clutter.KEY_End); await wait(300); await shot('icons');
    await key(Clutter.KEY_Control_L, Clutter.KEY_1); await wait(900);
    await key(Clutter.KEY_Home); await key(Clutter.KEY_Down); await key(Clutter.KEY_Right); await wait(600); await shot('list');
    GLib.file_set_contents(`${O}/step`, '1');
    const a = await win(/DesktopTweaks|tweaks/i); await wait(1500); a.activate(global.get_current_time()); await wait(500); await shot('app');
    log('done');
}}
