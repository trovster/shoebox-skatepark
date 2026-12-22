"""Build the bedroom props and render their proofs with blender -b -P scripts/props.py.
Optionally append -- trainer boot (or other model names) to rebuild just those.
All coordinates below are Blender Z-up. The exporter converts Z to glTF Y.
"""
import math
from math import cos, sin, pi, radians
from pathlib import Path
import struct
import json
import sys

import bpy
import bmesh
from mathutils import Vector as V

ROOT = Path(__file__).resolve().parents[1]
MODELS = ROOT / 'public/assets/models/props'
PROOFS = ROOT / 'art/raw'
INK, CREAM, YELLOW = '10132F', 'FFF6DC', 'FFCC21'
materials = {}


def material(color, rough=.62):
    if (color, rough) not in materials:
        mat = bpy.data.materials.new(color)
        if bpy.app.version < (5, 0, 0):
            mat.use_nodes = True
        shader = mat.node_tree.nodes.get("Principled BSDF")
        srgb = [int(color[i:i+2], 16) / 255 for i in (0, 2, 4)]
        linear = [c / 12.92 if c <= .04045 else ((c + .055) / 1.055)**2.4 for c in srgb]
        shader.inputs['Base Color'].default_value = (*linear, 1)
        shader.inputs['Roughness'].default_value = rough
        materials[color, rough] = mat
    return materials[color, rough]


def solid(verts, faces, colors, sharp=46):
    """Add a closed part, keeping smooth normals inside each rounded surface."""
    mesh = bpy.data.meshes.new('part')
    mesh.from_pydata(verts, [], faces)
    if isinstance(colors, str):
        colors = [colors] * len(faces)
    palette = list(dict.fromkeys(colors))
    for c in palette:
        mesh.materials.append(material(*c) if isinstance(c, tuple) else material(c))
    for poly, c in zip(mesh.polygons, colors, strict=True):
        poly.material_index = palette.index(c)
        poly.use_smooth = True
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    for edge in bm.edges:
        edge.smooth = edge.calc_face_angle() < radians(sharp)
    bmesh.ops.triangulate(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new('part', mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def loft(rings, paint, sharp=46):
    """Connect an ordered sequence of equal-sized sections."""
    n, m = len(rings[0]), len(rings)
    faces, colors = [], []

    def face(indices, i, j):
        faces.append(indices)
        colors.append(paint(i, j) if callable(paint) else paint)

    for i in range(m-1):
        for j in range(n):
            a, b = i*n, (i+1)*n
            k = (j+1) % n
            face((a+j, a+k, b+k, b+j), i, j)
    face(tuple(reversed(range(n))), -1, 0)
    face(tuple(range((m-1)*n, m*n)), m-1, 0)
    return solid([p for ring in rings for p in ring], faces, colors, sharp)


def block(loc, size, radius, color, segments=2):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    obj = bpy.context.object
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(material(color))
    bevel = obj.modifiers.new('Rounded edges', 'BEVEL')
    bevel.width, bevel.segments = radius, segments
    bpy.ops.object.modifier_apply(modifier=bevel.name)
    for f in obj.data.polygons:
        f.use_smooth = True
    obj.modifiers.new('Flat panels', 'WEIGHTED_NORMAL')
    bpy.ops.object.modifier_apply(modifier='Flat panels')


def circle(origin, u, v, n):
    return [V(origin) + u*cos(2*pi*j/n) + v*sin(2*pi*j/n) for j in range(n)]


def turned(center, axis, profile, colors, n=12, sharp=46):
    axis = V(axis).normalized()
    u = axis.orthogonal().normalized()
    v = axis.cross(u)
    rings = [circle(V(center)+axis*h, u*r, v*r, n) for h, r in profile]
    loft(rings, lambda i, j: colors[min(max(i, 0), len(colors)-1)], sharp)


def mirror(half):
    return half + [(x, -y, z) for x, y, z in half[-2:0:-1]]


def footwear(boot=False):
    rubber = '302332' if boot else CREAM
    lining = rubber if boot else INK
    body = 'CD803A' if boot else '2446AD'
    tongue = '764029' if boot else '182F78'
    trim = 'A75A2A' if boot else '4164D2'
    binding = '97B8FF'
    lace = rubber if boot else CREAM
    metal = ('F6AB4B' if boot else 'E7DBBE', .27)

    # Last outline, running from centre toe around the ball, waist and heel.
    footprint = [(4.5, 0), (4.44, .59), (4.24, 1.09), (3.85, 1.47),
                 (3.25, 1.68), (2.25, 1.76), (1.2, 1.72), (.15, 1.59),
                 (-1.04, 1.49), (-2.25, 1.54), (-3.28, 1.49),
                 (-3.99, 1.23), (-4.39, .72), (-4.5, 0)]

    def point(x, y, z):
        return V((x*1.055, y*1.035, 1.05 + (z-.65)*1.19) if boot else (x, y, z))

    def rise(x):
        return .034 * max(0, x-2)**2

    def sole(z, inset):
        return mirror([(x*(1-inset/4.5), y*(1-inset/1.7), z+rise(x))
                       for x, y in footprint])

    if boot:
        levels = [(.29, .09), (.36, .01), (.69, 0), (.75, .035),
                  (.83, .055), (.96, .04), (1.04, .13)]
        bands = [rubber, rubber, rubber, tongue, trim, 'F2A952']
        # Individual tread bars, narrower at the ends, with a cut-away arch.
        for x, width, length in [(-4.02, 1.85, .51), (-3.4, 2.56, .53),
                                 (-2.72, 2.77, .58), (-2.01, 2.77, .62),
                                 (-.51, 2.76, .58), (.21, 2.9, .58), (.93, 3.1, .58),
                                 (1.65, 3.25, .58), (2.37, 3.24, .58),
                                 (3.09, 3.1, .58), (3.78, 2.41, .54), (4.26, 1.33, .29)]:
            block((x*1.055, 0, .205+rise(x)), (length*1.055, width*1.065, .41), .065, rubber, 1)
    else:
        levels = [(0, .13), (.058, .035), (.13, 0), (.44, 0),
                  (.512, 0), (.6, 0), (.665, .065)]
        bands = ['BC7244', 'BC7244', rubber, tongue, rubber, rubber]
    loft([[(x*1.055, y*1.035, h) if boot else (x, y, h)
           for x, y, h in sole(z, inset)] for z, inset in levels],
         lambda i, j: bands[max(0, min(i, len(bands)-1))], 38)

    # Horizontal sections have a dipped front edge so the vamp flows into
    # the tongue. The toe seam curves right down to the sole at each side.
    rings = [mirror([point(x, y, .55+rise(x)) for x, y, _ in sole(0, .13)[:14]])]

    def row(x, z, drop, front, side, back_z, back_x, width):
        half = [point(x-dx, y, z-drop*f) for (dx, y), f in
                zip(front, (0, .054, .205, .415, .69, 1), strict=True)]
        # Keep rows distributed along the ankle as the instep turns upward.
        spread = max(0, (z-2.3)/2.38)
        for sx, f in zip(side, (.19, .52, .88), strict=True):
            sx -= .65*f*spread
            h = (z-drop)*(1-f)+back_z*f
            sy = 1.383 + .239*max(0, min(1, (sx+1.04)/2.95))
            sy -= .043*max(0, h-1.24)
            sy += .116*spread**4
            half.append(point(sx, sy, h))
        half.extend(point(back_x+dx, width*dy, back_z) for dx, dy in
                    [(2.01-.65*spread, 1), (1.15-.32*spread, .942), (.42, .762), (.108, .46), (0, 0)])
        rings.append(mirror(half))

    toe = (1.19, .15, -1.04)
    row(4.32, 1.12, .44, [(0, 0), (.07, .52), (.29, 1.02), (.71, 1.38),
                          (1.34, 1.57), (2.15, 1.61)], toe, .84, -4.32, 1.39)
    row(4.06, 1.48, .75, [(0, 0), (.07, .49), (.28, .94), (.66, 1.31),
                          (1.26, 1.54), (1.98, 1.61)], toe, 1.05, -4.31, 1.39)
    row(3.46, 1.76, .96, [(0, 0), (.045, .46), (.18, .9), (.41, 1.27),
                          (.86, 1.52), (1.44, 1.615)], toe, 1.27, -4.31, 1.4)
    row(2.35, 1.91, 1.03, [(0, 0), (.018, .44), (.076, .87), (.15, 1.21),
                           (.27, 1.49), (.39, 1.61)], toe, 1.48, -4.3, 1.4)
    row(2.28, 1.92, 1.025, [(0, 0), (.018, .44), (.076, .87), (.15, 1.21),
                            (.27, 1.49), (.39, 1.61)], toe, 1.55, -4.29, 1.4)

    # The tongue centre and the eyelet position on each row share the
    # same surface, so the lace paths follow the changing pitch of the shoe.
    throat = len(rings)
    for x, z, drop, sweep, w, sx, rear, heel, hw in [
        (1.83, 2.02, .91, .32, 1.56, .87, 1.83, -4.27, 1.39),
        (1.19, 2.24, .81, .49, 1.48, .19, 2.16, -4.24, 1.36),
        (.59, 2.56, .71, .62, 1.4, -.43, 2.48, -4.2, 1.32),
        (.04, 2.98, .59, .75, 1.35, -1.04, 2.87, -4.16, 1.29),
        (-.37, 3.53, .44, .88, 1.32, -1.52, 3.29, -4.13, 1.28),
        (-.59, 4.16, .25, .99, 1.32, -1.8, 3.96, -4.11, 1.31),
        (-.65, 4.68, .12, 1.04, 1.35, -1.84, 4.46, -4.1, 1.36),
    ]:
        front = [(sweep*a, w*b) for a, b in
                 [(0, 0), (.048, .29), (.18, .556), (.355, .756), (.63, .915), (1, 1)]]
        side = [sx+(heel+2.01-sx)*t for t in (0, .39, .73)]
        row(x, z, drop, front, side, rear, heel, hw)

    rim = len(rings)
    center = point(-2.39, 0, 4.57)

    def collar(scale, lift, tilt, extra=0):
        section = []
        for p in rings[rim-1]:
            relative = V(p)-center
            section.append(center+V((relative.x*scale, relative.y*scale,
                                     lift+relative.z*tilt + extra*max(0, relative.x-1))))
        rings.append(section)

    if boot:
        collar(1.005, .31, .83)
        collar(1.095, .39, .83)
        collar(1.14, .56, .83)
        collar(1.155, 1.18, .68)
        collar(1.115, 1.33, .68)
        collar(1.032, 1.4, .68)
        collar(.86, 1.4, .68)
        collar(.795, 1.29, .68)
    else:
        collar(1.007, .135, 1.12, .22)
        collar(.98, .218, 1.12, .22)
        collar(.89, .228, 1.12, .22)
        collar(.835, .162, 1.12, .22)
    inner = len(rings)
    collar(.78, -.42, .68)
    collar(.57, -1.69, .25)

    def leather(i, j):
        k = min(j, 25-j)
        if i >= inner-1:
            return lining
        if i >= rim-1:
            if boot:
                return [trim, tongue, tongue, tongue, trim, trim, body, trim][i-rim+1]
            return [trim, binding, binding, tongue][i-rim+1]
        if i < 5 and k < 5:
            if boot:
                return body if i < 4 else trim
            return CREAM if i < 4 else 'BC7244'
        if i >= throat-1 and k < 4:
            return tongue if k < 2 else trim
        if k >= 10 and i < 9:
            return trim
        return body
    loft(rings, leather, 52)

    if not boot:
        # Ankle patch with the lightning flash from the shoebox mark.
        for sign in (-1, 1):
            patch = V((-2.58, sign*1.316, 3.35))
            axis = V((-.075, sign, -.015)).normalized()
            turned(patch, axis, [(-.134, .67), (.065, .67), (.092, .638),
                                 (.094, .564), (.102, .515)],
                   [tongue, CREAM, CREAM, tongue], 20)
            bolt = [(.08, .38), (.294, .38), (.036, .054), (.225, .054),
                    (-.274, -.407), (-.08, -.066), (-.244, -.066)]
            loft([[patch + axis*t + V((x*sign, .075*x, z)) for x, z in bolt]
                  for t in (.091, .128)], YELLOW, 32)
            for x, y in [(-.72, 1.41), (-.19, 1.46)]:
                turned((x, y*sign, 1.125), (-.1, sign, 0),
                       [(-.1, .115), (.032, .115), (.044, .076), (.041, .068)],
                       [metal, metal, INK], 10)

    def surface(i, y):
        """Interpolate across the tongue to the metal eyelet."""
        r = rings[throat+i]
        a = min(2, int(y))
        return V(r[a]).lerp(V(r[a+1]), y-a)

    def normal(i, y):
        across = surface(i, min(3, y+.52))-surface(i, max(0, y-.52))
        up = surface(i+1, y)-surface(i-1, y)
        return across.cross(up).normalized()

    def reflected(p, sign):
        return V((p.x, sign*p.y, p.z))

    count = 7 if boot else 6
    eye = 2.82
    for i in range(count):
        for s in (-1, 1):
            turned(reflected(surface(i, eye), s), reflected(normal(i, eye), s),
                   [(-.048, .19), (.05, .195), (.07, .12), (.057, .096)],
                   [metal, metal, lining], 8, 42)

    def cross(i, j, sign, height):
        path = []
        axes = []
        for t in (0, .081, .254, .5, .746, .919, 1):
            y = abs(2*t-1)*eye
            side = sign if t < .5 else -sign
            p = surface(i, y).lerp(surface(j, y), t)
            n = normal(i, y).lerp(normal(j, y), t)
            if y == 0:
                n.y = 0
            n = reflected(n.normalized(), side)
            lift = .022 + (.075 + height*sin(pi*t)) * min(1, min(t, 1-t)*12)
            path.append(reflected(p, side)+lift*n)
            axes.append(n)
        sections = []
        for k, p in enumerate(path):
            tangent = (path[min(k+1, len(path)-1)]-path[max(k-1, 0)]).normalized()
            across = tangent.cross(axes[k]).normalized()
            up = across.cross(tangent)
            width = (.103 if boot else .145) if 0 < k < len(path)-1 else .072
            sections.append(circle(p, across*width, up*.075, 6))
        loft(sections, lace, 86)

    cross(0, 0, 1, .01)
    for i in range(count-1):
        cross(i, i+1, 1, .035)
        cross(i, i+1, -1, .187)


def pencil():
    # Six broad lacquered flats with a fine chamfer at each corner. Vary
    # the cut depth along each flat to give the sharpening its scallops.
    hexagon = []
    for k in range(6):
        a, b = k*pi/3, (k+1)*pi/3
        for t in (.048, .27, .5, .73, .952):
            y, z = cos(a)*(1-t)+cos(b)*t, sin(a)*(1-t)+sin(b)*t
            hexagon.append(V((0, y, z)))

    def section(x, radius, shape=0, scallop=False):
        ring = []
        for v in hexagon:
            offset = (v.length-.86)*1.16 if scallop else 0
            ring.append(V((x+offset, 0, 0))+v.normalized().lerp(v, shape)*radius)
        return ring

    lead = ('393048', .38)
    wood = 'FFC280'
    paint = (YELLOW, .34)
    loft([section(-3.25, .009), section(-3.235, .021), section(-2.985, .064),
          section(-2.31, .226, 1, True), section(2.235, .226, 1),
          section(2.255, .186)], lambda i, j: lead if i < 2 else wood if i == 2 else paint, 24)

    silver = ('C7C8D9', .23)
    recess = ('75738C', .29)
    profile = [(2.247, .19), (2.256, .213), (2.275, .221), (2.32, .221),
               (2.335, .211), (2.351, .211), (2.366, .22), (2.398, .22),
               (2.41, .211), (2.43, .211), (2.442, .218), (2.662, .218),
               (2.675, .211), (2.694, .211), (2.71, .22), (2.74, .22),
               (2.755, .211), (2.772, .211), (2.79, .221), (2.83, .221),
               (2.85, .21), (2.85, .185)]
    axis = (1, 0, 0)
    turned((0, 0, 0), axis, [(x, r*.957) for x, r in profile],
           [recess if i in (4, 8, 12, 16) else silver for i in range(len(profile))], 16, 34)
    turned((0, 0, 0), axis, [(2.8, .196), (3.18, .196), (3.224, .18),
                              (3.25, .14)], ['F46383'], 16)


def bow():
    satin = (YELLOW, .37)
    edge = ('FFE16A', .39)
    inside = ('EF920C', .48)

    # Swept strips. Each loop fans out from a pinched fold, rolls over and
    # tucks back under the centre. A rounded selvage catches the key light.
    path = [(.075, .48, .202), (.28, .6, .258), (.59, .805, .373),
            (.91, .925, .441), (1.16, .931, .467), (1.353, .856, .475),
            (1.467, .685, .478), (1.49, .473, .46), (1.436, .266, .44),
            (1.33, .139, .423), (1.143, .062, .414), (.887, .055, .39),
            (.597, .129, .34), (.285, .252, .278), (.075, .32, .199)]
    for sign in (-1, 1):
        sections = []
        for i, (x, z, w) in enumerate(path):
            prev, nex = path[max(0, i-1)], path[min(len(path)-1, i+1)]
            n = V((sign*(prev[1]-nex[1]), 0, nex[0]-prev[0])).normalized()
            center = V((sign*x, .13*x, z))
            section = []
            for f, h in [(-1, 0), (-.966, .038), (-.89, .05), (0, .05),
                         (.89, .05), (.966, .038), (1, 0), (.94, -.048),
                         (0, -.048), (-.94, -.048)]:
                ripple = .051*(1-f*f) + .04*f*sign*sin(i*.35)
                section.append(center+V((0, w*f, 0))+n*(h+ripple))
            sections.append(section)
        loft(sections, lambda i, j: inside if j >= 6 else edge if j in (1, 4) else satin, 54)

        # Swallowtail ends with a slight curl up off the floor.
        sections = []
        for i, (x, y, z, width) in enumerate([
            (.051, 0, .189, .145), (.14, -.335, .132, .198), (.356, -.613, .093, .269),
            (.53, -.822, .057, .304), (.718, -1.028, .065, .332),
            (.999, -1.35+(sign*.038), .127, .355)
        ]):
            section = []
            for u, dz in [(-1, 0), (-.95, .033), (-.85, .038), (0, .038), (.85, .038),
                          (.95, .033), (1, 0), (.935, -.034), (0, -.034), (-.935, -.034)]:
                notch = (.225*(1-abs(u))) if i == 5 else 0
                section.append((sign*(x+.8*u*width-.6*notch), y+.6*u*width+.8*notch,
                                z+dz+.041*u*u+u*.042*sin(i)))
            sections.append(section)
        loft(sections, lambda i, j: edge if j in (1, 4) else satin, 54)

    # Cushioned central wrap with rounded corners.
    block((0, -.014, .404), (.634, .823, .756), .19, YELLOW, 4)


def bed():
    walnut, trim, dark = '65382F', '874731', '442332'
    block((0, 0, 3), (2.26, 2.26, 6), .115, walnut)
    block((0, 0, .195), (2.3, 2.3, .36), .075, dark)
    block((0, 0, 5.83), (2.41, 2.39, .34), .066, trim)
    block((0, 0, 7.13), (20, 2.35, 2.26), .136, walnut)
    block((0, 0, 6.14), (19.94, 2.39, .245), .06, trim)
    for x in (-.65, .65):
        turned((x, -1.126, 5.17), (0, -1, 0), [(-.08, .12), (.025, .12),
                                                (.041, .096)], [dark, trim], 10)

    # The same stripe runs over the mattress and down the turned edge.
    # Generate whole cross-sections at stripe boundaries to avoid decals.
    blue, blue2 = '264390', '3358B9'
    light, pale = '759AE4', 'B8CAEF'
    stripes = [(0, blue)]
    for repeat in range(5):
        for offset, color in [(.41, blue2), (.56, light), (.65, blue2), (.84, pale),
                              (1.14, blue2), (1.37, light), (1.46, blue2), (1.62, blue),
                              (2, blue), (2.4, blue), (2.8, blue), (3.2, blue), (3.6, blue)]:
            stripes.append((repeat*4+offset, color))
    stripes.append((20, blue))
    rings = []
    for u, color in stripes:
        x = u-10
        fold = .19*sin(1.35*x+.27)+.1*sin(2.6*x+1.12)+.14*cos(.65*x)
        hem = 6.67+.31*cos(.91*x+.03)+.18*sin(1.76*x)+.235*fold
        lip = -1.93+.85*fold
        top = 9.07+.085*sin(x*1.9)+.04*cos(3*x)
        rings.append([(x, y, z) for y, z in [
            (1.4, top), (-.88, top+.035), (-1.32+fold*.3, top-.06),
            (-1.58+fold*.49, top-.29), (-1.685+fold*.63, top-.56),
            (-1.74+fold*.72, (top+hem)*.5), (lip+.047, hem+.29),
            (lip, hem+.162), (lip+.013, hem+.059), (lip+.085, hem),
            (lip+.224, hem+.016), (lip+.279, hem+.098),
            (lip+.27, hem+.215), (-1.49+.47*fold, 8.10),
            (-1.174, 8.21), (1.4, 8.21)
        ]])
    loft(rings, lambda i, j: blue if j >= 11 or i < 0 else stripes[i][1], 55)


def assemble(name):
    bpy.ops.object.select_all(action='SELECT')
    bpy.context.view_layer.objects.active = bpy.context.selected_objects[0]
    bpy.ops.object.join()
    obj = bpy.context.object
    obj.name = obj.data.name = name
    if name == 'pencil':
        # Rest the wood and the slightly wider ferrule on the same plane.
        obj.rotation_euler.y = math.atan2(.221*.957 - .226*cos(pi/6), 2.83+2.303)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    lo, hi = bounds([v.co for v in obj.data.vertices])
    offset = V(((hi.x+lo.x)/2, (hi.y+lo.y)/2, lo.z))
    for v in obj.data.vertices:
        v.co -= offset
    obj.data.update()
    bpy.context.view_layer.update()
    return obj


def bounds(points):
    return [V([fn(a) for a in zip(*points)]) for fn in (min, max)]


def export(obj):
    path = MODELS / (obj.name + '.glb')
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True,
                              export_yup=True, export_texcoords=False, export_animations=False,
                              export_cameras=False, export_lights=False)
    data = path.read_bytes()
    doc = json.loads(data[20:20+struct.unpack_from('<I', data, 12)[0]])
    tris = sum(doc['accessors'][p['indices']]['count'] // 3
               for m in doc['meshes'] for p in m['primitives'])
    print(obj.name, obj.dimensions[:], tris, 'tris', len(data), 'bytes', flush=True)
    assert tris < 4000 and len(data) < 250000


def proof(obj, view):
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.samples = 12
    scene.cycles.max_bounces = 4
    scene.cycles.use_denoising = True
    scene.render.resolution_x, scene.render.resolution_y = 800, 600
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    scene.view_settings.view_transform = 'Khronos PBR Neutral'
    scene.view_settings.exposure = {'bed': -.72, 'boot': -.76, 'trainer': -1.08}.get(obj.name, -1.31)
    world = bpy.data.worlds.new('Indigo')
    if bpy.app.version < (5, 0, 0):
        world.use_nodes = True
    world.node_tree.nodes.get('Background').inputs[0].default_value = (.32, .32, .72, 1)
    scene.world = world

    bpy.ops.object.camera_add()
    cam = scene.camera = bpy.context.object
    cam.data.type = 'ORTHO'
    rot = (-V(view)).to_track_quat('-Z', 'Y')
    cam.rotation_euler = rot.to_euler()
    lo, hi = bounds([rot.inverted() @ vert.co for vert in obj.data.vertices])
    span = max((hi.x-lo.x), (hi.y-lo.y)*4/3)
    cam.data.ortho_scale = span*1.19
    center = rot @ ((lo+hi)*.5)
    cam.location = center + V(view).normalized()*(span*2)
    bpy.ops.mesh.primitive_plane_add(size=400, location=(0, 0, -.0004))
    bpy.context.object.data.materials.append(material('484169'))

    for loc, tint, power, size in [
        ((.76, .7, .48), (1, .655, .36), 41, .65),
        ((-.64, .4, .76), (.62, .72, 1), 21, 1.04),
        ((.15, .92, -.64), (1, .53, .24), 19, .63),
    ]:
        delta = rot @ V(loc)*span
        bpy.ops.object.light_add(type='AREA', location=center+delta)
        light = bpy.context.object
        light.rotation_euler = (-delta).to_track_quat('-Z', 'Y').to_euler()
        light.data.shape = 'DISK'
        light.data.size = span*size
        light.data.energy = power*span**2
        light.data.color = tint
    scene.render.filepath = str(PROOFS / f'props-{obj.name}.png')
    bpy.ops.render.render(write_still=True)


def main():
    MODELS.mkdir(parents=True, exist_ok=True)
    PROOFS.mkdir(parents=True, exist_ok=True)
    jobs = {
        'pencil': (pencil, (-.53, -1, .737)),
        'bow': (bow, (.12, -1, .665)),
        'bed': (bed, (.365, -1, .205)),
        'trainer': (footwear, (.83, -1, .54)),
        'boot': (lambda: footwear(True), (.83, -1, .54)),
    }
    names = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else jobs
    for name in names:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        materials.clear()
        build, view = jobs[name]
        build()
        obj = assemble(name)
        export(obj)
        proof(obj, view)


if __name__ == '__main__':
    main()
