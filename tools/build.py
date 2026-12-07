#!/usr/bin/env python3
"""Build ../checklist.json from the .dsl sources in this folder."""
import json, re, os, sys
here = os.path.dirname(os.path.abspath(__file__))
KINDS = {'n': 'NOTE', 'a': 'CAUTION', 'w': 'WARNING', 'y': ''}

def split_item(s):
    if ' ~ ' in s:
        a, b = s.split(' ~ ', 1)
        return a.strip(), b.strip()
    return s.strip(), None

def parse_item(body):
    d = {}
    while True:
        m = re.match(r'\[([NI])\]\s*', body)
        if not m: break
        d['night' if m.group(1) == 'N' else 'ifr'] = True
        body = body[m.end():]
    item, action = split_item(body)
    d['item'] = item
    if action: d['action'] = action
    return d

def parse_checklist(path):
    phases, ph, sec, last, n = [], None, None, None, 0
    for raw in open(path, encoding='utf-8'):
        line = raw.rstrip('\n')
        if not line.strip() or line.startswith('#'): continue
        t, _, body = line.partition(' ')
        if t == 'P':
            parts = body.split('|')
            pid, label = parts[0], parts[1]
            fl = [f.strip() for f in parts[2].split(',') if f.strip()] if len(parts) > 2 else []
            ph = {'id': pid, 'label': label, 'ground': 'ground' in fl}
            if len(parts) > 3 and parts[3].strip(): ph['variant'] = parts[3].strip()
            ph['items'] = []; ph['notes'] = []; phases.append(ph)
            last = None
        elif t == 'S':
            sys.exit('S sections are no longer used')
        elif t == '1':
            n += 1
            it = parse_item(body)
            it['id'] = f"{ph['id']}.{len(ph['items'])+1}"
            if ph['ground']: it['groundOnly'] = True
            ph['items'].append(it); last = it
        elif t == '.':
            a, b = split_item(body)
            s = {'t': a}
            if b: s['a'] = b
            last.setdefault('sub', []).append(s)
        elif t in ('n','a','w','y'):
            last.setdefault('notes', []).append({'k': KINDS[t], 't': body})
        elif t in ('N', 'C', 'W'):
            ph['notes'].append({'k': {'N':'NOTE','C':'CAUTION','W':'WARNING'}[t], 't': body})
        else:
            sys.exit(f'bad line: {line}')
    return phases

def parse_emergency(path):
    procs, p = [], None
    for raw in open(path, encoding='utf-8'):
        line = raw.rstrip('\n')
        if not line.strip() or line.startswith('#'): continue
        t, _, body = line.partition(' ')
        if t == 'E':
            parts = body.split('|')
            p = {'id': parts[0], 'title': parts[1], 'group': parts[2], 'steps': []}
            if len(parts) > 3 and parts[3]: p['ia'] = {'title': parts[3], 'items': []}
            procs.append(p)
        elif t == 'm':
            i, a = split_item(body); d = {'item': i}
            if a: d['action'] = a
            p['ia']['items'].append(d)
        elif t == '1':
            i, a = split_item(body); d = {'t': 'step', 'item': i}
            if a: d['action'] = a
            p['steps'].append(d)
        elif t == '.':
            i, a = split_item(body); s = {'t': i}
            if a: s['a'] = a
            p['steps'][-1].setdefault('sub', []).append(s)
        elif t == 'c': p['steps'].append({'t': 'cond', 'text': body})
        elif t in KINDS: p['steps'].append({'t': 'note', 'k': KINDS[t], 'text': body})
        elif t == 'r': p['steps'].append({'t': 'ref', 'text': body})
        elif t == 't': p['steps'].append({'t': 'text', 'text': body})
        else: sys.exit(f'bad line: {line}')
    return procs

def parse_ref(path):
    sp = []
    for raw in open(path, encoding='utf-8'):
        if raw.startswith('V '):
            g, l, v = raw[2:].rstrip('\n').split('|'); sp.append({'group': g, 'label': l, 'value': v})
    return sp

phases = parse_checklist(os.path.join(here, 'checklist.dsl'))
procs = parse_emergency(os.path.join(here, 'emergency.dsl'))
ia_order = ['runway_malf', 'ef_inflight', 'fire_start', 'fire_flight', 'elec_fire', 'fuel_flow_loss', 'spin']
data = {
    'schema': 1,
    'airframe': {'id': 'da40-180', 'name': 'Diamond DA40-180',
                 'source': 'Chennault Flying Service DA-40 Abbreviated Flight Crew Checklist, 8 Mar 2024',
                 'disclaimer': 'Prototype, not for flight use. For training only; reference the AFM in a real emergency/abnormal operation.'},
    'phases': phases,
    'emergency': {'immediate': ia_order, 'procedures': procs},
    'reference': {'speeds': parse_ref(os.path.join(here, 'reference.dsl'))},
}
out = os.path.join(here, '..', 'checklist.json')
json.dump(data, open(out, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
tot = 0
for ph in phases:
    for s in [ph]:
        print(f"{ph['id']:16s} {ph['label'][:44]:44s} {len(s['items'])}" + (f"  [{s['variant']}]" if 'variant' in s else '')); tot += len(s['items'])
print('normal items', tot, '| phases', len(phases), '| emergency procedures', len(procs))
