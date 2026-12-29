    for (const n of ['light', 'dark']) { for (let i = 0; i < 80 && !global.get_window_actors().some(a => a.meta_window.title === n); i++) await wait(150); await wait(1100); await shot(n); }
    for (let i = 0; i < 100; i++) { try { if (new TextDecoder().decode(GLib.file_get_contents(`${O}/step`)[1]) === 'end') break; } catch { } await wait(150); } log('done');
}}
