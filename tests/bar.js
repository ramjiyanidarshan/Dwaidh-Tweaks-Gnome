    const ext = Main.extensionManager.lookup('macdock@local'); log('extension', ext?.state, ext?.error ?? ''); const p = Main.panel, bar = () => ext.stateObj._bar;
    const ok = (n, c, ...x) => log(c ? 'PASS' : 'FAIL', n, ...(c ? [] : x)); const alpha = () => p.get_theme_node().get_background_color().alpha, text = () => { const c = Main.panel.statusArea.dateMenu.get_theme_node().get_foreground_color(); return c.red > 128; };
    const bg = new Gio.Settings({schema_id: 'org.gnome.desktop.background'}); const put = async f => { bg.set_string('picture-uri', `file://${f}`); bg.set_string('picture-uri-dark', `file://${f}`); const w = bar()._wallpaper, old = w._image, t = now(); for (let i = 0; i < 60 && (w._image === old || !w._image); i++) await wait(200); log('wallpaper read in', Math.round((now() - t) / 1000), 'ms'); await wait(900); };
    const file = Gio.File.new_for_path(GLib.get_user_config_dir() + '/desktop-redesign/settings.json'); const set = async o => { file.replace_contents(JSON.stringify(o), null, false, 0, null); await wait(900); };
    await wait(1500); await put(`${O}/../white.png`); ok('clear on a bright wallpaper', alpha() === 0, alpha()); ok('dark text', !text()); await shot('white');
    Main.overview.show(); await wait(1200); ok('light text in the overview', text()); await shot('overview'); Main.overview.hide(); await wait(900);
    await put(`${O}/../photo`); ok('text suits the photo', text() === bar().light); log('photo text', text() ? 'light' : 'dark'); await shot('photo');
    await put(`${O}/../black.png`); ok('light text on a dark wallpaper', text() && alpha() === 0); await shot('black');
    await set({barTint: 50}); ok('tint', Math.abs(alpha() - 127) < 3, alpha()); await shot('tint'); await set({barClear: false}); ok('off restores the bar', alpha() === 255 || alpha() === 140, alpha()); ok('off cleans up', !p.has_style_class_name('macdock-bar') && !p.style); await shot('off');
    await set({}); ok('on again', alpha() === 0); log('done');
}}
