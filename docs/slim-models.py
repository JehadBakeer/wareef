"""Makes models/house-light.glb and models/env-light.glb from the full models.

    python3 docs/slim-models.py house.glb models/house-light.glb
    python3 docs/slim-models.py env.glb models/env-light.glb

The site never shows this model: live3d.js only draws it into the depth buffer and lights its floors. So the light
copies drop what is never looked at (normals, colours, materials), share the corners that stand in the same place, and
join the pieces of a mesh that are drawn the same way. Every triangle stays, exactly where it was.
The full models are in git at 7506597. centreTable() in live3d.js samples the corners of the full house, so its result
is kept in models/model.json ("centres"); make that again (Live3D.centres in the browser) if the house changes.
"""
import json
import struct
import sys

import numpy as np

# Pieces live3d.js picks out by their material's name (STREET_VIEW_CLEAR, VILLA_FRONT_CLEAR) stay on their own.
NAMED = ('ENV_LotWall', 'Adjacent villa')
TYPES = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


def read(path):
    data = open(path, 'rb').read()
    size = struct.unpack('<I', data[12:16])[0]
    return json.loads(data[20:20 + size]), data[20 + size + 8:]


def values(doc, body, index, parts):
    a = doc['accessors'][index]
    v = doc['bufferViews'][a['bufferView']]
    assert 'byteStride' not in v and 'sparse' not in a
    at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(body, TYPES[a['componentType']], a['count'] * parts, at).reshape(-1, parts)


def main(source, target):
    doc, body = read(source)
    blob = bytearray()
    out = {'asset': {'version': '2.0'}, 'scene': doc.get('scene', 0), 'scenes': doc['scenes'], 'nodes': doc['nodes'],
           'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': []}
    materials = {}

    def add(array, kind, target_kind, **extra):
        while len(blob) % 4:
            blob.append(0)
        out['bufferViews'].append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': array.nbytes, 'target': target_kind})
        blob.extend(array.tobytes())
        code = {np.dtype(t): c for c, t in TYPES.items()}[array.dtype]
        out['accessors'].append({'bufferView': len(out['bufferViews']) - 1, 'componentType': code, 'count': len(array), 'type': kind, **extra})
        return len(out['accessors']) - 1

    for mesh in doc['meshes']:
        groups = {}
        for piece in mesh['primitives']:
            assert piece.get('mode', 4) == 4
            material = doc['materials'][piece['material']] if 'material' in piece else {}
            name = material.get('name', '')
            key = (bool(material.get('doubleSided')), name if any(n in name for n in NAMED) else '')
            points = values(doc, body, piece['attributes']['POSITION'], 3)
            corners = values(doc, body, piece['indices'], 1)[:, 0] if 'indices' in piece else np.arange(len(points))
            groups.setdefault(key, []).append(points[corners])
        pieces = []
        for (double, name), parts in groups.items():
            soup = np.concatenate(parts)
            # np.unique by the bytes of each corner: only corners in exactly the same place are shared
            _, first, corner = np.unique(np.ascontiguousarray(soup).view('V12').ravel(), return_index=True, return_inverse=True)
            order = np.argsort(first)
            rank = np.empty_like(order)
            rank[order] = np.arange(len(order))
            points = soup[first[order]]
            corners = rank[corner.ravel()]
            corners = corners.astype(np.uint16 if len(points) < 65535 else np.uint32)
            if (double, name) not in materials:
                materials[double, name] = len(out['materials'])
                out['materials'].append({'name': name or 'plain', 'doubleSided': double})
            pieces.append({
                'attributes': {'POSITION': add(points, 'VEC3', 34962, min=points.min(0).tolist(), max=points.max(0).tolist())},
                'indices': add(corners, 'SCALAR', 34963), 'material': materials[double, name]})
        out['meshes'].append({'name': mesh.get('name', ''), 'primitives': pieces})
    while len(blob) % 4:
        blob.append(0)
    out['buffers'] = [{'byteLength': len(blob)}]
    text = json.dumps(out, separators=(',', ':')).encode()
    text += b' ' * (-len(text) % 4)
    with open(target, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 28 + len(text) + len(blob)))
        f.write(struct.pack('<II', len(text), 0x4E4F534A) + text)
        f.write(struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
    print(target, 28 + len(text) + len(blob), 'bytes,', sum(len(m['primitives']) for m in out['meshes']), 'pieces')


main(*sys.argv[1:3])
