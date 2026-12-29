"""Small isolated D-Bus for the hidden test desktop: passes messages between test programs only."""
import itertools, os, queue, socket, struct, sys, threading
from gi.repository import Gio, GLib
path = sys.argv[1]
if os.path.exists(path): os.unlink(path)
srv = socket.socket(socket.AF_UNIX); srv.bind(path); srv.listen(32)
ids = itertools.count(1); names = {}; peers = {}
CAP = Gio.DBusCapabilityFlags.NONE; BUS = 'org.freedesktop.DBus'
V = lambda sig, *a: GLib.Variant(sig, a)

def deliver(dst, blob):
    try: dst(blob)
    except OSError: pass

def owner_changed(n, old, new):
    for raw, ser in list(peers.values()):
        m = Gio.DBusMessage.new_signal('/org/freedesktop/DBus', BUS, 'NameOwnerChanged')
        m.set_body(V('(sss)', n, old, new)); m.set_sender(BUS); m.set_serial(next(ser)); deliver(raw, bytes(m.to_blob(CAP)))

def client(c):
    f = c.makefile('rb'); me = f':1.{next(ids)}'; ser = itertools.count(1)
    # Each program has its own queue, so one that is slow to read cannot hold up the others.
    out = queue.SimpleQueue(); raw = out.put
    def write():
        try:
            while (b := out.get()) is not None: c.sendall(b)
        except OSError: pass
    threading.Thread(target=write, daemon=True).start()
    def send(m):
        m.set_sender(BUS); m.set_destination(me); m.set_serial(next(ser)); raw(bytes(m.to_blob(CAP)))
    try:
        f.read(1)
        while True:
            l = f.readline().strip()
            if not l: return
            if l.startswith(b'AUTH'):
                c.sendall(b'REJECTED EXTERNAL\r\n' if b'EXTERNAL' not in l else b'DATA\r\n' if len(l.split()) < 3 else b'OK 0123456789abcdef0123456789abcdef\r\n')
            elif l == b'BEGIN': break
            else: c.sendall(b'OK 0123456789abcdef0123456789abcdef\r\n' if l.startswith(b'DATA') else b'ERROR\r\n')
        while True:
            h = f.read(16)
            if len(h) < 16: return
            e = '<' if h[:1] == b'l' else '>'
            body, _, arr = struct.unpack(e + 'III', h[4:16])
            m = Gio.DBusMessage.new_from_blob(h + f.read((arr + 7) // 8 * 8 + body), CAP)
            d = m.get_destination(); d = names.get(d, d)
            if d in peers:
                m.set_sender(me); deliver(peers[d][0], bytes(m.to_blob(CAP))); continue
            if m.get_message_type() == Gio.DBusMessageType.SIGNAL and not d:
                m.set_sender(me); blob = bytes(m.to_blob(CAP))
                for w, _s in list(peers.values()): deliver(w, blob)
            if m.get_message_type() != Gio.DBusMessageType.METHOD_CALL: continue
            quiet = bool(m.get_flags() & Gio.DBusMessageFlags.NO_REPLY_EXPECTED)
            k = m.get_member(); b = m.get_body(); a = b.unpack() if b else (); after = r = None
            if d == BUS:
                if k == 'Hello': r = V('(s)', me); after = me; peers[me] = (raw, ser)
                elif k == 'RequestName': names[a[0]] = me; r = V('(u)', 1); after = a[0]
                elif k == 'ReleaseName': names.pop(a[0], None); r = V('(u)', 1)
                elif k == 'NameHasOwner': r = V('(b)', a[0] in names or a[0] in peers)
                elif k == 'GetNameOwner' and (a[0] in names or a[0] in peers): r = V('(s)', names.get(a[0], a[0]))
                elif k in ('ListNames', 'ListActivatableNames'): r = V('(as)', [BUS, *names, *peers])
                elif k in ('AddMatch', 'RemoveMatch', 'UpdateActivationEnvironment'): r = ()
            if r is None:
                q = m.new_method_error_literal(BUS + ('.Error.NameHasNoOwner' if k == 'GetNameOwner' else '.Error.ServiceUnknown'), 'isolated test bus')
            else:
                q = m.new_method_reply()
                if r != (): q.set_body(r)
            if not quiet: send(q)
            if after:
                s = Gio.DBusMessage.new_signal('/org/freedesktop/DBus', BUS, 'NameAcquired'); s.set_body(V('(s)', after)); send(s)
                if after != me: owner_changed(after, '', me)
    except (OSError, GLib.Error) as x: print(me, x, flush=True)
    finally:
        peers.pop(me, None); out.put(None)
        for n in [n for n, o in list(names.items()) if o == me]: names.pop(n, None); owner_changed(n, me, '')

while True:
    c, _ = srv.accept(); threading.Thread(target=client, args=(c,), daemon=True).start()
