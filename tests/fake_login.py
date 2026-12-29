"""Pretends to be the login service (GDM) and the list of accounts, on the test bus. Accepts one made-up password.
Usage: fake_login.py FOLDER 'Name One,Name Two' [gdm]"""
import os, sys
import gi
gi.require_version('Gdm', '1.0')
from gi.repository import Gdm, Gio, GLib
folder, people = sys.argv[1], sys.argv[2].split(',')
GOOD = 'test-only'; greeter = sys.argv[3:] == ['gdm']
bus = Gio.bus_get_sync(Gio.BusType.SYSTEM)
say = lambda *a: print('LOGIN', *a, flush=True)
VERIFIER, GREETER = 'org.gnome.DisplayManager.UserVerifier', 'org.gnome.DisplayManager.Greeter'
SESSION = '/org/gnome/DisplayManager/Session'
wrong = {}

def session(address_name, reauth):
    path = f'{folder}/run/{address_name}'
    if os.path.exists(path): os.unlink(path)
    server = Gio.DBusServer.new_sync(f'unix:path={path}', Gio.DBusServerFlags.AUTHENTICATION_ALLOW_ANONYMOUS, Gio.dbus_generate_guid(), None, None)
    def connected(_s, c):
        def emit(iface, name, sig=None, *a): c.emit_signal(None, SESSION, iface, name, GLib.Variant(sig, a) if sig else None)
        def call(_c, _p, _i, iface, method, args, inv):
            a = args.unpack()
            if method in ('BeginVerificationForUser', 'BeginVerification'):
                service = a[0]
                if service != 'gdm-password':
                    inv.return_value(None); emit(VERIFIER, 'ServiceUnavailable', '(ss)', service, ''); return
                say('begin', *a); inv.return_value(None); emit(VERIFIER, 'ConversationStarted', '(s)', service)
                GLib.timeout_add(400, lambda: emit(VERIFIER, 'SecretInfoQuery', '(ss)', service, 'Password: ') and False)
            elif method == 'AnswerQuery':
                inv.return_value(None); right = a[1] == GOOD; say('answer', 'right' if right else 'wrong')
                def reply():
                    if right:
                        emit(VERIFIER, 'VerificationComplete', '(s)', a[0])
                        if not reauth:
                            for o in conns: o.emit_signal(None, SESSION, GREETER, 'SessionOpened', GLib.Variant('(ss)', (a[0], '')))
                    else:
                        emit(VERIFIER, 'Problem', '(ss)', a[0], 'Sorry, that didn’t work. Please try again.'); emit(VERIFIER, 'VerificationFailed', '(s)', a[0]); emit(VERIFIER, 'ConversationStopped', '(s)', a[0])
                GLib.timeout_add(400, reply)
            elif method == 'GetTimedLoginDetails': inv.return_value(GLib.Variant('(bsi)', (False, '', 0)))
            else:
                if method in ('Cancel', 'StartSessionWhenReady'): say(method)
                inv.return_value(None)
        for i in (Gdm.UserVerifier, Gdm.Greeter): c.register_object(SESSION, i.interface_info(), call, None, None)
        conns.append(c); return True
    server.connect('new-connection', connected); server.start(); keep.append(server)
    return server.get_client_address()
keep = []; conns = []; count = iter(range(1000))

def manager(_c, _s, _p, _i, method, _a, inv):
    if method == 'OpenReauthenticationChannel' and greeter: # as the real one does for somebody who is not signed in yet
        inv.return_dbus_error('org.freedesktop.DBus.Error.AccessDenied', 'No session available')
    elif method in ('OpenSession', 'OpenReauthenticationChannel'):
        inv.return_value(GLib.Variant('(s)', (session(f'login{next(count)}', method != 'OpenSession'),)))
    else: inv.return_value(None)
bus.register_object('/org/gnome/DisplayManager/Manager', Gdm.Manager.interface_info(), manager, lambda *_: GLib.Variant('s', '51'), None)

ACC = 'org.freedesktop.Accounts'; me = GLib.get_user_name()
names = {f'/org/freedesktop/Accounts/User{1000 + n}': (os.getuid() + n, me if n == 0 else f'user{n}', real) for n, real in enumerate(people)}
PROPS = {'Uid': 't', 'UserName': 's', 'RealName': 's', 'AccountType': 'i', 'HomeDirectory': 's', 'Shell': 's', 'Email': 's', 'Language': 's', 'Languages': 'as', 'Session': 's',
         'SessionType': 's', 'XSession': 's', 'Location': 's', 'LoginFrequency': 't', 'LoginTime': 'x', 'LoginHistory': 'a(xxa{sv})', 'IconFile': 's', 'Saved': 'b', 'Locked': 'b',
         'PasswordMode': 'i', 'PasswordHint': 's', 'AutomaticLogin': 'b', 'SystemAccount': 'b', 'LocalAccount': 'b'}
XML = f'''<node><interface name="{ACC}"><method name="ListCachedUsers"><arg type="ao" direction="out"/></method>
<method name="FindUserByName"><arg type="s" direction="in"/><arg type="o" direction="out"/></method><method name="FindUserById"><arg type="x" direction="in"/><arg type="o" direction="out"/></method>
<signal name="UserAdded"><arg type="o"/></signal><signal name="UserDeleted"><arg type="o"/></signal>
<property name="DaemonVersion" type="s" access="read"/><property name="HasNoUsers" type="b" access="read"/><property name="HasMultipleUsers" type="b" access="read"/><property name="AutomaticLoginUsers" type="ao" access="read"/></interface>
<interface name="{ACC}.User"><signal name="Changed"/>{''.join(f'<property name="{k}" type="{t}" access="read"/>' for k, t in PROPS.items())}</interface></node>'''
info = Gio.DBusNodeInfo.new_for_xml(XML)
def accounts(_c, _s, _p, _i, method, args, inv):
    if method == 'ListCachedUsers': return inv.return_value(GLib.Variant('(ao)', (list(names),)))
    want = args.unpack()[0]
    for path, (uid, name, _r) in names.items():
        if want in (uid, name): return inv.return_value(GLib.Variant('(o)', (path,)))
    inv.return_dbus_error(ACC + '.Error.Failed', 'no such user')
def about(_c, _s, _p, _i, name):
    return {'DaemonVersion': GLib.Variant('s', '23'), 'HasNoUsers': GLib.Variant('b', False), 'HasMultipleUsers': GLib.Variant('b', len(names) > 1), 'AutomaticLoginUsers': GLib.Variant('ao', [])}[name]
def person(_c, _s, path, _i, name):
    uid, user, real = names[path]; t = PROPS[name]
    fixed = {'Uid': uid, 'UserName': user, 'RealName': real, 'AccountType': 1, 'HomeDirectory': f'/home/{user}', 'Shell': '/bin/bash', 'Saved': True, 'LocalAccount': True, 'LoginFrequency': 5}
    return GLib.Variant(t, fixed.get(name, False if t == 'b' else [] if t[0] == 'a' else '' if t == 's' else 0))
bus.register_object('/org/freedesktop/Accounts', info.interfaces[0], accounts, about, None)
for path in names: bus.register_object(path, info.interfaces[1], None, person, None)
for n in ('org.gnome.DisplayManager', ACC): Gio.bus_own_name_on_connection(bus, n, 0, None, None)
GLib.MainLoop().run()
