"""Builds and renders the study room behind Studigo's window.

    blender --background --factory-startup --python scripts/character/room.py -- <picture.png>

A shelf of books, a lamp and two plants, all out of focus, lit from the same side as he is.
The app's copy, apps/web/public/mascot/character/room.webp, is this picture mixed with 26% cream
(250, 240, 222), which keeps him the strongest thing in the window.
"""
import math, random, sys
import bpy

out = sys.argv[sys.argv.index("--") + 1]
rand = random.Random(11)
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
scene = bpy.context.scene


def material(name, colour, rough=.7, glow=0):
    m = bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*colour, 1); b.inputs["Roughness"].default_value = rough
    if glow: b.inputs["Emission Color"].default_value = (*colour, 1); b.inputs["Emission Strength"].default_value = glow
    return m


def box(at, size, m, tilt=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=at, rotation=(0, tilt, 0)); o = bpy.context.object
    o.scale = size; o.data.materials.append(m)
    return o


def ball(at, size, m):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=24, ring_count=14, location=at); o = bpy.context.object
    o.scale = size; o.data.materials.append(m)
    return o


wall, wood, pale = material("wall", (.70, .60, .46)), material("wood", (.50, .33, .19)), material("pale", (.66, .52, .36))
books = [material(f"book{i}", c) for i, c in enumerate([(.40, .17, .11), (.15, .27, .25), (.50, .33, .16), (.62, .53, .40), (.19, .24, .30), (.32, .17, .11), (.38, .39, .28), (.68, .62, .51)])]
leaf, pot, lamp = material("leaf", (.15, .27, .10)), material("pot", (.60, .30, .16)), material("lamp", (1, .84, .62), glow=1.05)

# x to the right, y away from us, z up; he stands at the origin and the wall is behind him
box((0, 2.3, 1), (9, .1, 6), wall)
for x in (-2.35, -.98): box((x, 1.95, .8), (.07, .5, 4.2), pale)
for z in (-.55, .22, .99, 1.76): box((-1.66, 1.95, z), (1.36, .5, .06), pale)
for z in (-.52, .25, 1.02):
    x = -2.28
    while x < -1.12:
        w, h = rand.uniform(.06, .13), rand.uniform(.42, .62)
        if rand.random() > .1: box((x + w / 2, 1.86, z + h / 2), (w * .92, .32, h), rand.choice(books), rand.choice((0, 0, 0, .08)))
        x += w
for z, a, b in ((1.42, .95, 2.3), (.30, .72, 2.4), (-.55, .72, 2.4)): box(((a + b) / 2, 1.98, z), (b - a, .46, .06), wood)
x = 1.62
while x < 2.3:
    w, h = rand.uniform(.07, .13), rand.uniform(.36, .54); box((x + w / 2, 1.88, -.52 + h / 2), (w * .92, .3, h), rand.choice(books)); x += w


def plant(x, z, size, n):
    bpy.ops.mesh.primitive_cone_add(vertices=24, radius1=.13 * size, radius2=.18 * size, depth=.3 * size, location=(x, 1.85, z + .15 * size)); bpy.context.object.data.materials.append(pot)
    for i in range(n):
        a, up = i / n * 2 * math.pi + rand.uniform(-.2, .2), rand.uniform(.25, 1.25)
        o = ball((x + math.cos(a) * .24 * size * math.cos(up * .8), 1.85 + math.sin(a) * .16 * size, z + (.36 + .34 * math.sin(up)) * size), (.17 * size, .05 * size, .045 * size), leaf)
        o.rotation_euler = (0, -up if math.cos(a) > 0 else up - math.pi, 0)


plant(1.28, .33, 1.25, 22); plant(1.42, 1.45, .6, 12)
# the lamp: a round shade that glows on the wall between the shelf and him
ball((-.60, 2.0, 1.22), (.30, .16, .36), lamp)
box((-.60, 2.05, .3), (.035, .035, 1.6), wood)
# the edge of the table he stands behind
box((0, -.10, -.62), (6, 1.1, .16), material("table", (.80, .60, .38), .45))


def area(at, to, size, power, colour):
    data = bpy.data.lights.new("light", "AREA"); data.size, data.energy, data.color = size, power, colour
    o = bpy.data.objects.new("light", data); scene.collection.objects.link(o); o.location = at
    o.rotation_euler = (to[0] - at[0], to[1] - at[1], to[2] - at[2]) and __import__("mathutils").Vector([t - a for t, a in zip(to, at)]).to_track_quat("-Z", "Y").to_euler()


area((2.4, -2.2, 3.4), (0, 2, .6), 2.4, 150, (1, .91, .79)); area((-3, -1.6, 1.6), (0, 2, .6), 3, 48, (1, .87, .72))
world = bpy.data.worlds.new("world"); scene.world = world; world.use_nodes = True
world.node_tree.nodes["Background"].inputs[0].default_value = (1, .90, .76, 1); world.node_tree.nodes["Background"].inputs[1].default_value = .42

cam = bpy.data.cameras.new("camera"); eye = bpy.data.objects.new("camera", cam); scene.collection.objects.link(eye); scene.camera = eye
eye.location = (0, -4.6, .75); eye.rotation_euler = (math.radians(89), 0, 0)
cam.lens = 62; cam.dof.use_dof = True; cam.dof.focus_distance = 4.3; cam.dof.aperture_fstop = .2
scene.render.engine = "CYCLES"; scene.cycles.device = "CPU"; scene.cycles.samples = 96; scene.cycles.use_denoising = True; scene.cycles.max_bounces = 4
scene.render.resolution_x, scene.render.resolution_y = 800, 760
scene.view_settings.view_transform = "Standard"; scene.view_settings.exposure = 0
scene.render.image_settings.file_format = "PNG"; scene.render.filepath = out
bpy.ops.render.render(write_still=True)
