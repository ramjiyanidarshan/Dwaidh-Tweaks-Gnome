    const MT = await import('resource:///org/gnome/shell/ui/messageTray.js'), g = () => Main.extensionManager.lookup('macdock@local').stateObj._glass;
    const w = await win(/glass/i); await wait(1500); Main.messageTray._notification?.destroy(); await wait(700); let bad = 0, n = 0, slow = 0;
    for (let i = 0; i < 16; i++) {
        const s = MT.getSystemSource(), note = new MT.Notification({source: s, title: `Note ${i}`, body: 'text '.repeat(1 + i * 5), urgency: 3}); if (i % 2) note.addAction('Reply', () => {}); s.addNotification(note); await wait(380 + (i % 4) * 60);
        const x = [...g()._all.values()].find(q => q.kind === 'note'); n++;
        const fits = () => x?.actor.visible && x.actor.width === x._target.width && x.actor.height === x._target.height;
        if (!fits()) { await wait(700); slow++; }
        if (!fits()) { bad++; log('bad', i, !!x, x?.actor.width, x?._target.width); }
        note.destroy(); await wait(330);
    }
    const left = [...g()._all.values()].filter(q => q.kind === 'note').length, holders = Main.messageTray._bannerBin.get_children().length;
    log(bad || left || holders ? 'FAIL' : 'PASS', `${n} notifications in a row`, bad, left, holders); log('needed longer:', slow); const mark = GLib.DateTime.new_now_local().format('%H:%M:%S'); log('windows from', mark);
    GLib.file_set_contents(`${O}/step`, '3'); for (let j = 0; j < 40 && [...g()._all.values()].filter(q => q.kind === 'window').length < 2; j++) await wait(250); await wait(800); log('done');
}}
