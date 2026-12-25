# Runs inside Blender for Orbitry (studio.mjs). Reads one job, writes one answer.
import bpy, bmesh, json, sys, os, io, math, traceback, contextlib
from mathutils import Vector
job = json.load(open(sys.argv[-1], encoding='utf-8'))
HIDE = {'CAMERA', 'LIGHT', 'EMPTY', 'ARMATURE', 'LATTICE', 'SPEAKER', 'LIGHT_PROBE'}

def bring(src):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    ext = os.path.splitext(src)[1].lower()
    if ext in ('.glb', '.gltf'): bpy.ops.import_scene.gltf(filepath=src)
    elif ext == '.fbx': bpy.ops.import_scene.fbx(filepath=src)
    elif ext == '.obj': bpy.ops.wm.obj_import(filepath=src)
    elif ext == '.stl': bpy.ops.wm.stl_import(filepath=src)
    elif ext == '.ply': bpy.ops.wm.ply_import(filepath=src)

def shown(): return [o for o in bpy.context.scene.objects if not o.hide_render]
def r(v): return [round(x, 3) for x in v]

def facts():
    s = bpy.context.scene; deps = bpy.context.evaluated_depsgraph_get(); rows = []; bad = []; total = 0
    for o in s.objects:
        tris = 0
        if o.type in {'MESH', 'CURVE', 'SURFACE', 'FONT', 'META'}:
            ev = o.evaluated_get(deps)
            try: me = ev.to_mesh()
            except RuntimeError: me = None
            if me:
                me.calc_loop_triangles(); tris = len(me.loop_triangles); ev.to_mesh_clear()
        if not o.hide_render: total += tris
        rows.append(dict(name=o.name, type=o.type.lower(), tris=tris, at=r(o.matrix_world.translation), size=r(o.dimensions), mods=[m.type.lower() for m in o.modifiers], mats=[m.material.name for m in o.material_slots if m.material]))
        if o.type != 'MESH': continue
        if any(abs(x - 1) > 0.001 for x in o.scale): bad.append(o.name + ': scale is not applied (' + ', '.join('%.2f' % x for x in o.scale) + ')')
        if len(o.data.polygons) > 2000000: bad.append(o.name + ': too large to check its shape'); continue
        b = bmesh.new(); b.from_mesh(o.data)
        holes = sum(1 for e in b.edges if e.is_boundary); multi = sum(1 for e in b.edges if not e.is_manifold and not e.is_boundary and not e.is_wire); flip = sum(1 for e in b.edges if e.is_manifold and not e.is_contiguous)
        loose = sum(1 for v in b.verts if not v.link_edges) + sum(1 for e in b.edges if e.is_wire); zero = sum(1 for f in b.faces if f.calc_area() < 1e-10); many = sum(1 for f in b.faces if len(f.verts) > 4)
        closed = b.edges and not holes and not multi and not flip and b.faces
        if closed and b.calc_volume(signed=True) < 0: bad.append(o.name + ': inside out (all faces point inward)')
        b.free()
        for n, text in ((holes, 'open edges (it has holes or is not solid)'), (multi, 'edges shared by more than two faces'), (flip, 'edges where the faces point in different directions'), (loose, 'loose points or edges'), (zero, 'faces without any area'), (many, 'faces with more than 4 corners')):
            if n: bad.append('%s: %d %s' % (o.name, n, text))
        if o.data.materials and not o.data.uv_layers and any(m and m.node_tree and any(x.type == 'TEX_IMAGE' for x in m.node_tree.nodes) for m in o.data.materials): bad.append(o.name + ': has a picture texture but no UV map')
    for m in bpy.data.materials: # This picture shows the preview color, a render and an export do not.
        n = next((x for x in m.node_tree.nodes if x.type == 'BSDF_PRINCIPLED'), None) if m.users and m.node_tree else None
        if n and not n.inputs['Base Color'].is_linked and max(abs(x - .8) for x in n.inputs['Base Color'].default_value[:3]) < .01 and max(abs(x - .8) for x in m.diffuse_color[:3]) > .05: bad.append('Material ' + m.name + ': its color is only set for the preview (diffuse_color). Set Base Color of its Principled BSDF too, or it renders white')
    for i in bpy.data.images:
        if i.source == 'FILE' and not i.packed_file and i.users and i.filepath and not os.path.exists(bpy.path.abspath(i.filepath, library=i.library)): bad.append('Texture is missing: ' + i.filepath)
    u = s.unit_settings; rows.sort(key=lambda x: -x['tris'])
    return dict(scene=dict(objects=len(s.objects), triangles=total, materials=len([m for m in bpy.data.materials if m.users]), frames=[s.frame_start, s.frame_end], engine=s.render.engine.replace('BLENDER_', '').lower(), camera=s.camera.name if s.camera else '', unit=(u.system.lower() + ' units') if u.system != 'NONE' else 'no units'), list=rows[:40], more=max(0, len(rows) - 40), problems=bad[:40])

def corners():
    return [o.matrix_world @ Vector(c) for o in shown() if o.type not in HIDE for c in o.bound_box] or [Vector((x, y, z)) for x in (-1, 1) for y in (-1, 1) for z in (-1, 1)]

# A camera on that side, just far enough to see everything.
def aim(direction):
    pts = corners(); mid = Vector([(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(3)]); s = bpy.context.scene; x = s.render; shape = x.resolution_x / max(1, x.resolution_y)
    data = bpy.data.cameras.new('OrbitryView'); cam = bpy.data.objects.new('OrbitryView', data); s.collection.objects.link(cam); data.angle = math.radians(40); wide = math.tan(math.radians(20)); w = wide * min(1, shape); h = wide * min(1, 1 / shape)
    d = Vector(direction).normalized(); turn = (-d).to_track_quat('-Z', 'Y'); back = turn.inverted(); far = 0.01
    for p in pts: q = back @ (p - mid); far = max(far, q.z + abs(q.x) * 1.12 / w, q.z + abs(q.y) * 1.12 / h)
    cam.location = mid + d * far; cam.rotation_euler = turn.to_euler(); data.clip_start = far / 1000; data.clip_end = far * 100; return cam

def engine(s, name):
    ids = {'workbench': ['BLENDER_WORKBENCH'], 'eevee': ['BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'], 'cycles': ['CYCLES']}[name]
    for i in ids:
        try: s.render.engine = i; return
        except TypeError: pass
    raise RuntimeError('This Blender has no ' + name + ' engine.')

def card():
    try:
        p = bpy.context.preferences.addons['cycles'].preferences
        for kind in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI'):
            try: p.compute_device_type = kind
            except TypeError: continue
            p.get_devices(); mine = [d for d in p.devices if d.type == kind]
            if mine:
                for d in p.devices: d.use = d.type == kind
                bpy.context.scene.cycles.device = 'GPU'; return
    except Exception: pass

# Four looks in one picture: from the corner, the front, the side and above. Fast, without the scene's own lights.
def picture(png):
    s = bpy.context.scene; engine(s, 'workbench'); sh = s.display.shading; sh.light = 'STUDIO'; sh.color_type = 'TEXTURE' if any(i.users and i.source == 'FILE' for i in bpy.data.images) else 'MATERIAL'; sh.show_cavity = True; sh.show_shadows = False; sh.show_object_outline = True
    world = bpy.data.worlds.new('OrbitryGrey'); world.color = (.03, .032, .04); s.world = world; s.render.film_transparent = False; s.render.use_compositing = False; s.render.use_sequencer = False; s.render.use_border = False; s.render.resolution_x = 560; s.render.resolution_y = 420; s.render.resolution_percentage = 100; s.render.use_multiview = False
    f = s.render.image_settings; 
    if hasattr(f, 'media_type'): f.media_type = 'IMAGE'
    f.file_format = 'PNG'; f.color_mode = 'RGB'; f.color_depth = '8'
    try: s.view_settings.view_transform = 'Standard'
    except TypeError: pass
    import numpy as np; tiles = []
    for d in ((1, -1.3, .8), (0, -1, 0), (1, 0, 0), (0, -.001, 1)):
        cam = aim(d); s.camera = cam; s.render.filepath = png + '.tile.png'; bpy.ops.render.render(write_still=True)
        i = bpy.data.images.load(s.render.filepath); a = np.empty(560 * 420 * 4, dtype=np.float32); i.pixels.foreach_get(a); tiles.append(a.reshape(420, 560, 4)); bpy.data.images.remove(i); os.remove(s.render.filepath); bpy.data.objects.remove(cam)
    a = np.concatenate([np.concatenate([tiles[2], tiles[3]], 1), np.concatenate([tiles[0], tiles[1]], 1)], 0)
    out = bpy.data.images.new('OrbitrySheet', 1120, 840); out.pixels.foreach_set(a.ravel()); out.filepath_raw = png; out.file_format = 'PNG'; out.save()

def save(to):
    ext = os.path.splitext(to)[1].lower()
    if ext == '.glb': bpy.ops.export_scene.gltf(filepath=to, export_format='GLB', use_renderable=True, export_apply=True)
    elif ext == '.fbx': bpy.ops.export_scene.fbx(filepath=to, path_mode='COPY', embed_textures=True)
    elif ext == '.obj': bpy.ops.wm.obj_export(filepath=to, path_mode='RELATIVE')
    elif ext == '.stl': bpy.ops.wm.stl_export(filepath=to)
    elif ext == '.ply': bpy.ops.wm.ply_export(filepath=to)

def go():
    op = job['op']; src = job['src']
    if src and not src.lower().endswith('.blend'): bring(src)
    if op == 'look':
        a = facts(); picture(job['png']); return a
    if op == 'export':
        save(job['to']); return {}
    if op == 'render':
        s = bpy.context.scene
        if job.get('engine'): engine(s, job['engine'])
        if s.render.engine == 'CYCLES': card()
        if job.get('samples'):
            if s.render.engine == 'CYCLES': s.cycles.samples = job['samples']
            elif hasattr(s, 'eevee'): s.eevee.taa_render_samples = job['samples']
        if job.get('width'): s.render.resolution_x = job['width']; s.render.resolution_percentage = 100
        if job.get('height'): s.render.resolution_y = job['height']; s.render.resolution_percentage = 100
        if job.get('frame') is not None: s.frame_set(job['frame'])
        if not s.camera: s.camera = aim((1, -1.3, .8))
        if not s.world: s.world = bpy.data.worlds.new('OrbitryGrey'); s.world.color = (.05, .05, .055)
        if not any(o.type == 'LIGHT' for o in shown()):
            sun = bpy.data.objects.new('OrbitrySun', bpy.data.lights.new('OrbitrySun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (.7, .2, .5); s.collection.objects.link(sun)
        f = s.render.image_settings
        if hasattr(f, 'media_type'): f.media_type = 'IMAGE'
        f.file_format = 'JPEG' if job['to'].lower().endswith('.jpg') else 'PNG'; s.render.filepath = job['to']; bpy.ops.render.render(write_still=True); return dict(width=s.render.resolution_x, height=s.render.resolution_y)
    if op == 'run':
        if not src: bpy.ops.wm.read_factory_settings(use_empty=True)
        said = io.StringIO()
        try:
            with contextlib.redirect_stdout(said): exec(compile(open(job['script'], encoding='utf-8').read(), job['script'], 'exec'), {'__name__': '__main__', 'bpy': bpy, '__file__': job['script']})
        except BaseException:
            t = traceback.format_exc().split('\n'); at = next((i for i, x in enumerate(t) if job['script'] in x.replace('\\', '/')), 0)
            return dict(error='The script failed, so nothing was saved.\n' + '\n'.join(t[at:])[-1800:])
        if bpy.context.object and bpy.context.object.mode != 'OBJECT': bpy.ops.object.mode_set(mode='OBJECT')
        bpy.context.view_layer.update(); bpy.ops.wm.save_as_mainfile(filepath=job['to'], check_existing=False)
        a = facts(); a['said'] = said.getvalue()[-2000:].strip(); picture(job['png']); return a

try: answer = go()
except Exception as e: answer = dict(error='Blender could not do that: ' + str(e).strip()[-600:])
json.dump(answer, open(job['answer'], 'w', encoding='utf-8'))
