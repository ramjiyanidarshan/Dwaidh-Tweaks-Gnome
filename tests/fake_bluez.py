"""Pretends to be the Bluetooth service, and UPower for its batteries, on the test bus. Reads its devices from a JSON file, again on every change.
{"powered": true, "devices": {"01": {"Alias": "...", "Icon": "...", "Class": n, "Connected": true, "Battery": 90}}}"""
import json, sys
from gi.repository import Gio, GLib
BASE = '/org/bluez/hci0'; A, D = 'org.bluez.Adapter1', 'org.bluez.Device1'
bus = Gio.bus_get_sync(Gio.BusType.SYSTEM); state = {}; last = ''
P = lambda n, t: f'<property name="{n}" type="{t}" access="readwrite"/>'
XML = {A: P('Address', 's') + P('Name', 's') + P('Alias', 's') + P('Powered', 'b') + P('Discovering', 'b') + P('PowerState', 's'),
       D: P('Address', 's') + P('Name', 's') + P('Alias', 's') + P('Icon', 's') + P('Class', 'u') + P('Paired', 'b') + P('Trusted', 'b') + P('Connected', 'b') + P('LegacyPairing', 'b') + P('UUIDs', 'as') + P('Adapter', 'o')}
def objects(cfg):
    out = {BASE: {A: {'Address': 's:00:00:00:00:00:00', 'Name': 's:test', 'Alias': 's:test', 'Powered': cfg['powered'], 'Discovering': False, 'PowerState': 's:on' if cfg['powered'] else 's:off'}}}
    for k, d in cfg['devices'].items():
        o = out[f'{BASE}/dev_{k}'] = {D: {'Address': f's:00:00:00:00:00:{k}', 'Name': 's:' + d['Alias'], 'Alias': 's:' + d['Alias'], 'Icon': 's:' + d.get('Icon', ''), 'Class': d.get('Class', 0), 'Paired': True, 'Trusted': True, 'Connected': d['Connected'], 'LegacyPairing': False, 'UUIDs': [], 'Adapter': 'o:' + BASE}}
    return out
def var(v):
    if isinstance(v, bool): return GLib.Variant('b', v)
    if isinstance(v, int): return GLib.Variant('u', v)
    if isinstance(v, list): return GLib.Variant('as', v)
    return GLib.Variant(*v) if isinstance(v, tuple) else GLib.Variant(v[0], v[2:])
wrap = lambda ifs: {i: {k: var(v) for k, v in p.items()} for i, p in ifs.items()}
def emit(path, iface, name, sig, *a): bus.emit_signal(None, path, iface, name, GLib.Variant(sig, a))
def managed(c, s, p, i, m, a, inv): inv.return_value(GLib.Variant('(a{oa{sa{sv}}})', ({k: wrap(v) for k, v in state.items()},)))
def reload():
    global state, last, power
    try: text = open(sys.argv[1]).read(); new = objects(json.loads(text))
    except (OSError, ValueError): return True
    if text == last: return True
    last = text; old, state = state, new; M = 'org.freedesktop.DBus.ObjectManager'
    for p in old.keys() - new.keys(): emit('/', M, 'InterfacesRemoved', '(oas)', p, list(old[p]))
    for p, ifs in new.items():
        added = {i: v for i, v in ifs.items() if i not in old.get(p, {})}
        if added: emit('/', M, 'InterfacesAdded', '(oa{sa{sv}})', p, wrap(added))
        for i, v in ifs.items():
            ch = {k: x for k, x in v.items() if i in old.get(p, {}) and old[p][i][k] != x}
            if ch: emit(p, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', '(sa{sv}as)', i, wrap({i: ch})[i], [])
    # UPower hears about a device from Bluetooth, so its battery always comes second.
    GLib.timeout_add(150, lambda b={k: d for k, d in json.loads(text)['devices'].items() if 'Battery' in d}: batteries(b))
    return True
# ---- UPower ----
U = 'org.freedesktop.UPower'; UP = '/org/freedesktop/UPower'; power = {}; ids = {}
KIND = {'audio-headset': 17, 'input-mouse': 5, 'input-keyboard': 6, 'phone': 8, 'input-gaming': 12}
def about(k, d):
    v = GLib.Variant
    return {'NativePath': v('s', f'{BASE}/dev_{k}'), 'Serial': v('s', f'00:00:00:00:00:{k}'), 'Model': v('s', d['Alias']), 'Vendor': v('s', ''), 'Type': v('u', KIND.get(d.get('Icon'), 28)), 'Percentage': v('d', d['Battery']),
            'IsPresent': v('b', True), 'PowerSupply': v('b', False), 'State': v('u', 0), 'BatteryLevel': v('u', 1), 'WarningLevel': v('u', 1), 'IconName': v('s', ''), 'UpdateTime': v('t', 1)}
def batteries(new):
    global power
    old, power = power, new
    for k, d in new.items():
        path = f'{UP}/devices/headset_dev_{k}'
        if k not in ids:
            info = Gio.DBusNodeInfo.new_for_xml('<node><interface name="%s.Device">%s</interface></node>' % (U, ''.join(P(n, x.get_type_string()) for n, x in about(k, d).items())))
            ids[k] = bus.register_object(path, info.interfaces[0], None, lambda c, s, p, i, n, k=k: about(k, power[k])[n], None)
            emit(UP, U, 'DeviceAdded', '(o)', path)
        elif old.get(k) != d:
            emit(path, 'org.freedesktop.DBus.Properties', 'PropertiesChanged', '(sa{sv}as)', U + '.Device', {'Percentage': GLib.Variant('d', d['Battery'])}, [])
    for k in list(ids):
        if k not in new: emit(UP, U, 'DeviceRemoved', '(o)', f'{UP}/devices/headset_dev_{k}'); bus.unregister_object(ids.pop(k))
def upower(c, s, p, i, m, a, inv):
    if m == 'EnumerateDevices': inv.return_value(GLib.Variant('(ao)', ([f'{UP}/devices/headset_dev_{k}' for k in ids],)))
    else: inv.return_value(GLib.Variant('(o)', (UP + '/devices/DisplayDevice',)))
bus.register_object(UP, Gio.DBusNodeInfo.new_for_xml(f'<node><interface name="{U}"><method name="EnumerateDevices"><arg type="ao" direction="out"/></method><method name="GetDisplayDevice"><arg type="o" direction="out"/></method><signal name="DeviceAdded"><arg type="o"/></signal><signal name="DeviceRemoved"><arg type="o"/></signal>{P("DaemonVersion", "s")}{P("OnBattery", "b")}{P("LidIsClosed", "b")}{P("LidIsPresent", "b")}</interface></node>').interfaces[0], upower, lambda c, s, p, i, n: GLib.Variant('s', '1.90') if n == 'DaemonVersion' else GLib.Variant('b', False), None)
reload(); Gio.bus_own_name_on_connection(bus, U, 0, None, None)
node = Gio.DBusNodeInfo.new_for_xml('<node><interface name="org.freedesktop.DBus.ObjectManager"><method name="GetManagedObjects"><arg type="a{oa{sa{sv}}}" direction="out"/></method></interface></node>')
bus.register_object('/', node.interfaces[0], managed, None, None)
Gio.bus_own_name_on_connection(bus, 'org.bluez', 0, None, None)
GLib.timeout_add(100, reload); GLib.MainLoop().run()
