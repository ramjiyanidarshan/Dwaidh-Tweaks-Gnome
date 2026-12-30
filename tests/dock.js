    // Rests the pointer on dock icons: Files and Navigator list your folders, other apps do not.
    const ext = Main.extensionManager.lookup('macdock@local'); for (let i = 0; i < 50 && ext?.state !== 1; i++) await wait(100);
    const ok = (n, c, ...x) => log(c ? 'PASS' : 'FAIL', n, ...(c ? [] : x));
    const until = async (f, ms = 6000) => { for (let i = 0; i < ms / 100 && !f(); i++) await wait(100); return !!f(); };
    const home = GLib.get_home_dir(), apps = `${GLib.get_user_data_dir()}/applications`; GLib.mkdir_with_parents(apps, 0o755); GLib.mkdir_with_parents(`${home}/Sample folder`, 0o755);
    const NAV = 'io.github.ramjiyanidarshan.Navigator.desktop', OTHER = 'test.other.desktop', FILES = 'org.gnome.Nautilus.desktop';
    for (const [id, name] of [[NAV, 'Navigator'], [OTHER, 'Other']]) GLib.file_set_contents(`${apps}/${id}`, `[Desktop Entry]\nType=Application\nName=${name}\nExec=true\nIcon=folder\n`);
    const system = Shell.AppSystem.get_default(); ok('apps found', await until(() => system.lookup_app(NAV) && system.lookup_app(OTHER)));
    const dock = new Gio.Settings({schema_id: 'org.gnome.shell.extensions.dash-to-dock'}); const shell = new Gio.Settings({schema_id: 'org.gnome.shell'}), icons = [FILES, NAV, OTHER];
    // On a busy computer the test's settings file can be read again before it is written, which loses these.
    const keep = () => { if (dock.get_string('dock-position') !== 'BOTTOM') dock.set_string('dock-position', 'BOTTOM'); if (!dock.get_boolean('dock-fixed')) dock.set_boolean('dock-fixed', true); if (shell.get_strv('favorite-apps').join() !== icons.join()) shell.set_strv('favorite-apps', icons); }; keep();
    const effect = () => [...ext.stateObj._effects.values()].at(-1), source = id => effect()?._sources().find(s => s.app?.get_id() === id);
    ok('icons in the dock', await until(() => (keep(), icons.every(source))));
    const find = (a, c) => a.style_class?.split(' ').includes(c) ? a : a.get_children().map(x => find(x, c)).find(Boolean);
    const texts = a => [a.text ?? '', ...a.get_children().map(texts)].join(' ');
    // The dock rebuilds its icons after a change, so wait until they stay in place for a second.
    const settled = async () => { const spots = () => [FILES, NAV, OTHER].map(id => source(id)?.base.get_transformed_position().join() ?? '').join(' '); for (let same = 0, old = '', i = 0; same < 10 && i < 150; i++) { keep(); const s = spots(); same = s === old && !s.split(' ').includes('') ? same + 1 : 0; old = s; await wait(100); } };
    const rest = async id => { mv(960, 400); await until(() => !effect()?._popup); await settled(); const [x, y] = source(id).base.get_transformed_position(), [w, h] = source(id).base.get_transformed_size(); mv(x + w / 2, y + h / 2 - 3); await wait(60); mv(x + w / 2, y + h / 2); await until(() => effect()._popup, 4000); await wait(700); return effect()._popup; };
    const file = Gio.File.new_for_path(GLib.get_user_config_dir() + '/desktop-redesign/settings.json'), set = async o => { file.replace_contents(JSON.stringify(o), null, false, 0, null); await wait(900); };
    for (const [id, name] of [[FILES, 'files'], [NAV, 'navigator']]) { const p = await rest(id); ok(`${name} shows folders`, p && find(p, 'macdock-files')); ok(`${name} lists what is inside`, p && texts(p).includes('Sample folder'), p ? texts(p) : 'no popup'); await shot(name); }
    ok('other apps have no folders', !await rest(OTHER));
    await set({filesPopup: false}); ok('the switch turns it off', !await rest(NAV));
    await set({}); ok('and on again', !!await rest(NAV)); log('done');
}}
