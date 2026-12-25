// The model format and the brief, in the words Claude (or any AI) gets them: the character
// editor sends these with every request, and `npm run art:pack` puts them in the pack for other AIs.

export const PROMPT_INTRO = `You design low-detail 3D models for a top-down strategy game. They are drawn small (about 40 pixels tall) from a tilted camera, so silhouette, proportions, colour areas and one or two signature features matter; fine detail does not.`;

/** How the data works. */
export const FORMAT = `A model is JSON: {"name", "palette": {slot: "#rrggbb"}, "bones": [{"id","parent"?,"at":[x,y,z],"rot"?:[deg,deg,deg],"scale"?: number (0 hides it until an animation grows it, e.g. a muzzle flash)}],
"parts": [{"bone"?, "shape", "size", "at"?:[x,y,z], "rot"?:[deg x,y,z], "color": palette slot | "team" | "teamDark", "shade"?: slot (colour at the part's bottom, blending up to "color" at its top: cheap volume, e.g. a pauldron team -> teamDark), "outline"?: false (no ink line: tiny or thin details), "mirror"?: true | boneId, "glow"?: bool, "seg"?, "cut"?, "round"?, "arc"?, "detail"?, "points"?, "depth"?, "bevel"?}],
"style"?: {"outline"?: ink width (0 = none), "rim"?: 0..1 edge light (heroes)},
"anims": {"idle"|"walk"|"attack": {"length": seconds, "loop"?: false, "tracks": {"<bone>.rot.<x|y|z>" (degrees) | "<bone>.pos.<x|y|z>" | "<bone>.scale.<all|x|y|z>": [[time, value, ease?], ...]}}}}
Shapes and size: box [w,h,d] (round = corner radius); sphere [w,h,d] (cut 0..1 keeps the top part); cyl [rTop,h,rBottom]; cone [r,h]; capsule [r,length]; torus [r,thickness] (arc degrees); rock [w,h,d] faceted lump (detail 0|1); gem [w,h,d] octahedron; lathe points [[r,y],...]; extrude points [[x,y],...] outline in the x/y plane, depth along z.
Space: y up, the model faces +z, its right hand is -x. Parts sit at "at" relative to their bone; bones are relative to their parent. "mirror": a copy at -x (on the same bone, or on the named bone, e.g. armR -> armL).
Units: about 1.2-1.8 tall, feet at y=0, centred on the origin. Buildings: 1 unit = 1 map tile, footprint centred on the origin, ground at y=0.
Team colour: use "team" and "teamDark" on parts that should show which side the model is on (the game recolours them per player); keep enough of it to read at 40 pixels. Keep every other colour away from team-like hues (blue, red, yellow, green), or a unit can read as the wrong side.
Ease: sine (default), linear, in, out, back. Units need idle, walk and attack, and may have death ("loop": false, ending lying still; without one the game topples the model backwards); buildings need idle (attack if they shoot) and sink into the ground on their own when destroyed.
Keep it readable from above at small size: a clear silhouette, a few big signature features, not many tiny parts.`;

/** For squad heroes: drawn live in 3D and much bigger on screen than RTS units. */
export const HERO_INTRO = `You design a 3D hero for a top-down squad shooter. The player controls it up close: it is drawn live (not baked), about 70-100 pixels tall, from a camera tilted 55 degrees down. From above, the helmet, shoulders, backpack and gun are what the eye sees first: put detail there, keep the silhouette strong (broad shoulders, narrow waist, solid boots), give each colour a light and a dark step ("shade" on big plates), and drop tiny parts nobody sees.`;

/** For squad creatures: drawn live in 3D, small on screen and many at once. */
export const CREATURE_INTRO = `You design a 3D creature (an alien bug) for a top-down squad shooter. It is drawn live, about 30-60 pixels across, from a camera tilted 55 degrees down, with dozens on screen at once: the game draws every one of a kind together, from a few poses taken out of its idle, walk and attack clips. Make it read by its silhouette and one or two strong colours (glowing spots where it is dangerous); legs and a clear head end; few, chunky parts. Keep the bone names the clips use.`;
