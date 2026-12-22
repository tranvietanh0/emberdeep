# Emberdeep

A complete 3D action RPG that runs in the browser. Pick a hero, fight down through five floors, beat the Hollow King, take the Ember back.

**[Play it here](https://emberdeep.tranvietanh0507.workers.dev/)** (desktop or phone, about 8 MB, no install)

![Title screen with the four heroes](docs/images/title.jpg)

| | |
|---|---|
| ![Knight fighting in the Forgotten Cellars](docs/images/cellars.jpg) | ![Boss fight in the Rime Reliquary](docs/images/reliquary.jpg) |
| ![The Ember Forge](docs/images/forge.jpg) | ![Malgrath, the final boss](docs/images/throne.jpg) |

## What is in the game

- **Combat.** Melee combos, projectiles, dodge rolls with invulnerability, critical hits, knockback, and burn, poison, slow, freeze and stun. Every heavy enemy attack is announced on the floor before it lands.
- **Four heroes.** Knight, Barbarian, Ranger and Mage, each with their own attack and three skills.
- **Inventory.** Seven gear slots, a 24-slot bag, five rarities, 13 random stats, six legendary powers, item comparison, a merchant, and smith upgrades.
- **Levels.** Five themed floors, generated from a seed, with treasure rooms, shrines, spike traps, lava and breakable props.
- **Enemies.** Seven enemy types, five elite modifiers, and five bosses with eight attack patterns split over two or three phases.
- **Progression.** 20 hero levels, nine talents in four tiers, autosave at each floor, hard mode, and a stronger new cycle after the ending.

![Inventory with item comparison](docs/images/gear.jpg)

## Controls

| Input | Action |
|---|---|
| W A S D | Move |
| Left mouse | Attack toward the cursor |
| Space or right mouse | Dodge |
| Q, E, R | Skills (unlock at levels 1, 3, 6) |
| 1 | Potion |
| F | Interact |
| I, T, Esc | Gear, talents, menu |

On a touch screen, drag anywhere to move and use the on-screen buttons. Aiming is automatic.

## Run it locally

Needs Node 22 or newer.

```bash
npm install
npm run dev       # development server
npm test          # unit tests
npm run build     # typecheck, then a static build in dist/
```

`dist/` is plain static files with relative paths, so it can be hosted anywhere.

## How it is built

TypeScript, Three.js and Vite. There is no game framework and no backend.

| Folder | Contents |
|---|---|
| `src/data` | Heroes, skills, enemies, bosses, items, talents and floors as plain data. Most balance and content changes happen here. |
| `src/world` | Dungeon generator, collision, pathfinding, and the level meshes |
| `src/entities` | Player, enemies, bosses, projectiles, character animation |
| `src/systems` | Combat rules, loot, stats, inventory, saves |
| `src/render` | Renderer, lighting, post-processing, particles |
| `src/ui` | HUD, menus, character window |

The dungeon generator, stats, loot and inventory do not depend on rendering. The simulation runs on a fixed 60 Hz step and reads one `Intent` object, which keyboard, touch and the autopilot all produce. That makes it straightforward to add a gamepad or replays.

### Adding content

- A new enemy is one entry in `src/data/enemies.ts`, plus its weight in a floor's `enemies` list.
- A new floor is one entry in `src/data/floors.ts` and a boss in `BOSSES`. Per-floor health and damage scaling is at the top of `src/systems/world.ts`.
- To rebuild the models from the original packs, clone the three KayKit repositories listed in `LICENSE.md` into one folder and run `npm run assets -- <folder>`.

### Autopilot

The game can play itself, which is how full runs from the first floor to the ending are checked for every hero:

```
?autoplay=mage&speed=4            # knight, barbarian, rogue or mage
?autoplay=knight&care=0.4&hard    # a careless player on hard mode
```

## License

The source is public so it can be evaluated. It is not open source: see [LICENSE.md](LICENSE.md). Commercial licenses are available. The 3D models are CC0 by [Kay Lousberg](https://kaylousberg.itch.io/).
