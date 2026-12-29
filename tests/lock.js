    const ok = (n, c, ...x) => log(c ? 'PASS' : 'FAIL', n, ...(c ? [] : x));
    const greeter = Main.sessionMode.isGreeter, one = GLib.getenv('PEOPLE') !== 'two';
    const until = async (f, what, t = 6000) => { for (let i = 0; i < t / 100; i++) { if (f()) return true; await wait(100); } log('gave up on', what); return false; };
    const type = async s => { for (const c of s) { kb.notify_keyval(now(), c.charCodeAt(0), 1); kb.notify_keyval(now(), c.charCodeAt(0), 0); await wait(40); } };
    const at = a => { const [x, y] = a.get_transformed_position(), [w, h] = a.get_transformed_size(); return [x, y, w, h].map(Math.round).join(); };
    const all = (a, re, out = []) => { if (re.test(a.style_class ?? '')) out.push(a); a.get_children().forEach(c => all(c, re, out)); return out; };
    const shield = Main.screenShield; Main.messageTray.bannerBlocked = true;
    const me = () => greeter ? 'macgreeter@local' : 'maclock@local', state = () => Main.extensionManager.lookup(me());
    if (!greeter) { await wait(1200); shield.lock(true); }
    await until(() => shield._dialog, 'the screen'); await until(() => shield._dialog._maclock, 'the look'); await wait(1800);
    const d = shield._dialog, p = () => d._authPrompt; log('extension', state()?.state, state()?.error ?? '');
    ok('dressed', d.has_style_class_name('maclock') && d._maclock?._undo.length > 0);
    const kids = all(shield._lockDialogGroup, /maclock-(date|time)/); ok('one date and time', kids.length === 2 && kids.every(k => k.mapped), kids.length);
    ok('the time has no AM or PM', /^\d{1,2}:\d\d$/.test(kids[1]?.text), kids[1]?.text);
    ok('the time is on the screen', kids[1].get_transformed_size()[0] > 150, at(kids[1])); log('time', at(kids[1]), 'date', at(kids[0]));
    let rest = '-';
    if (!greeter) {
        const pill = all(d, /maclock-pill/)[0]; rest = at(pill); ok('password box waits', pill.mapped, rest); ok('sharp wallpaper', d._backgroundGroup.get_children().every(w => !w.get_effect('blur').enabled));
        ok('nothing asked yet', !p()); mv(900, 500); mv(905, 505); await wait(900); await shot('1-locked'); await type('wro'); await until(() => p()?._entryArea.visible, 'the box');
    } else if (one) { await until(() => p()._entryArea.visible, 'the box'); ok('straight to the password', p().visible && !d._userSelectionBox.visible); }
    else { await until(() => d._userList.numItems() === 2, 'the people'); await wait(300); ok('list of people', d._userSelectionBox.visible && d._userList.numItems() === 2, d._userList.numItems()); const faces = all(d._userSelectionBox, /maclock-avatar/).filter(a => a.mapped).map(a => at(a).split(',').map(Number)), names = all(d._userSelectionBox, /maclock-name/).filter(a => a.mapped).map(a => a.text);
        ok('side by side, with names', faces.length === 3 && faces.every(f => f[1] === faces[0][1] && f[2] === 64 && f[3] === 64) && new Set(faces.map(f => f[0])).size === 3, JSON.stringify(faces)); log('row', JSON.stringify(faces), names.join()); ok('in the middle', Math.abs(faces[0][0] + faces.at(-1)[0] + 64 - 1920) < 3); ok('Other… comes last', names.length === 3 && names[2] === 'Other…', names.join());
        ok('Ubuntu’s list is not shown', !all(d._userSelectionBox, /user-widget/).some(a => a.mapped)); await shot('1-list');
        const picked = () => [...d._userList._items.values()].findIndex(i => i.has_style_pseudo_class('selected') || i.has_key_focus()); const first = picked(); await key(Clutter.KEY_Right); ok('arrow keys move along', first === 0 && picked() === 1, first, picked()); await key(Clutter.KEY_Left); await key(Clutter.KEY_Return); await until(() => p()._entryArea.visible, 'the box'); }
    await wait(500); const e = () => p()._entry, spot = at(e()); log('box', spot, 'waiting box', rest); ok('box size', spot.endsWith(',200,32'), spot);
    if (!greeter) { ok('same place as the waiting box', spot === rest, spot, rest); ok('first keys are kept', e().text === 'wro', e().text.length); await type('ng'); }
    else { ok('hint', e().hint_text === 'Enter Password', e().hint_text); ok('no arrow yet', !p()._nextButton.visible); await shot('2-ready'); await type('wrong'); }
    for (let i = 0; i < 20 && e().text.length !== 5; i++) await wait(100); // the last key may still be on its way
    ok('focus and dots', global.stage.key_focus === e().clutter_text && e().clutter_text.password_char !== '' && e().text.length === 5); ok('arrow while typing', p()._nextButton.visible); await wait(200); await shot('3-typing');
    await key(Clutter.KEY_Return); ok('never without a box', all(p(), /maclock-pill|prompt-entry-area/).some(a => a.mapped)); await until(() => p()?._message.opacity === 255 && p()._message.text, 'the message'); await wait(700);
    ok('message fits', (() => { const [, y, , h] = at(p()._message).split(',').map(Number); return y + h <= 1070; })(), at(p()._message)); ok('says it was wrong', /didn.t work/.test(p()?._message.text), p()?._message.text); ok('box is empty again', e().text === '' && !p()._nextButton.visible); ok('box did not move', at(e()) === spot, at(e())); await shot('4-wrong');
    await key(Clutter.KEY_Caps_Lock); await wait(400); ok('caps lock is shown', p()._capsLockWarningLabel.opacity === 255 || !global.stage.context.get_backend().get_default_seat().get_keymap().get_caps_lock_state()); await shot('5-caps'); await key(Clutter.KEY_Caps_Lock); await wait(300);
    if (greeter) {
        await key(Clutter.KEY_Escape); await until(() => d._userSelectionBox.visible, 'the list'); ok('back shows the list', d._userSelectionBox.visible && d._notListedButton.visible); await wait(400); await shot('6-back');
        await key(Clutter.KEY_Return); await until(() => p()._entryArea.visible && p().visible, 'the box'); ok('and in again', p().visible); await wait(400);
    } else {
        await key(Clutter.KEY_Escape); await until(() => !p(), 'the end of typing'); await wait(500); ok('Escape goes back', all(d, /maclock-pill/)[0].mapped && d.visible && shield.locked); await wait(500);
        await type('t'); await until(() => p()?._entryArea.visible, 'the box'); await key(Clutter.KEY_BackSpace);
    }
    if (GLib.getenv('BREAK')) { // at the worst moment: with the password box open
        d._maclock.fail(new Error('on purpose')); await wait(600); ok('normal screen after a failure', !d.has_style_class_name('maclock') && !all(shield._lockDialogGroup, /^maclock/).length && p()._entryArea.mapped); await shot('6-normal'); }
    await type('test-only'); await key(Clutter.KEY_Return);
    if (!greeter && await until(() => p()?.verificationStatus === 3, 'the right password')) shield.deactivate(false); // what the real service does through systemd
    if (greeter) { ok('signed in', await until(() => d.opacity === 0, 'signing in')); }
    else { ok('unlocked', await until(() => !shield.locked && !shield._dialog, 'unlocking')); const left = () => [...all(global.stage, /^maclock/).map(a => a.style_class)]; await until(() => !left().length, 'tidying up', 5000); ok('nothing left', !left().length, ...left()); ok('desktop mode', Main.sessionMode.currentMode === 'ubuntu', Main.sessionMode.currentMode);
        for (let n = 2; n < 4; n++) { // locking without the animation puts the hidden desktop to sleep, so not that
            shield.lock(true); await until(() => shield._dialog?._maclock, 'locking again'); ok(`locks again (${n})`, shield.locked && shield._dialog.has_style_class_name('maclock') && all(shield._lockDialogGroup, /maclock-time/).length === 1);
            await wait(700); shield.deactivate(true); await until(() => !shield.locked && !shield._dialog && !left().length, 'unlocking again'); ok(`and unlocks (${n})`, !shield.locked && !left().length, ...left()); }
    }
    log('done');
}}
