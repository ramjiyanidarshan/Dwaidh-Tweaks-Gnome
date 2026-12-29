    // Pictures for the README, taken from a fresh install. See look.sh.
    const ext = Main.extensionManager.lookup('macdock@local'); for (let i = 0; i < 50 && ext?.state !== 1; i++) await wait(100); log(ext?.state === 1 ? 'PASS' : 'FAIL', 'extension runs', ext?.error ?? '');
    const w = () => ext.stateObj._widgets.widgets;
    const MT = await import('resource:///org/gnome/shell/ui/messageTray.js');
    const quiet = async () => { for (const s of Main.messageTray.getSources()) s.destroy(); await wait(900); };
    Main.overview.hide(); mv(960, 540); await wait(7000);
    w().weather.show({name: 'Pune', weather: [{icon: '02d', description: 'few clouds'}], main: {temp: 27, feels_like: 28, humidity: 48}, wind: {speed: 3}});
    GLib.file_set_contents(`${O}/../bt`, JSON.stringify({powered: true, devices: {'01': {Alias: 'Headset', Icon: 'audio-headset', Class: 0x240404, Connected: true, Battery: 90}}})); await wait(3500);
    const p = Object.fromEntries(Object.entries(w()).map(([n, x]) => [n, [x.actor.x, x.actor.y]])); log(p.cpu[0] === 1765 && p.memory[0] === 1604 && p.time[0] === 876 ? 'PASS' : 'FAIL', 'widgets where the design has them', JSON.stringify(p));
    log(Main.panel.has_style_class_name('macdock-bar') ? 'PASS' : 'FAIL', 'clear top bar'); await quiet(); await shot('desktop');
    const app = await win(/DesktopTweaks/); for (let i = 0; i < 60 && !app.get_frame_rect().width; i++) await wait(250); app.activate(global.get_current_time()); await wait(1500); const f = app.get_frame_rect(); log('window', f.x, f.y, f.width, f.height); await shot('settings');
    app.minimize(); await wait(500);
    const src = MT.getSystemSource(); src.addNotification(new MT.Notification({source: src, title: 'Dwaidh Tweaks was updated', body: 'Log out and back in to finish.', urgency: 2})); await wait(1500); await shot('notification');
    await quiet();
    mv(930, 1079); for (let i = 0; i < 12; i++) { ptr.notify_relative_motion(now(), 0, 40); await wait(40); } await wait(900); await shot('dock');
    Main.panel.statusArea.quickSettings.menu.open(false); await wait(900); await shot('control'); log('done');
}}
