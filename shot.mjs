<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="description" content="ExitGhost: ring the midnight bell and watch rehearsal spirits find the way out of a haunted venue. Redraw the walls, rerun, compare." />
    <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%230b1220'/%3E%3Cpath d='M8 26V13a8 8 0 0 1 16 0v13l-3-3-2.5 3L16 23l-2.5 3L11 23z' fill='%238fd8ff'/%3E%3Ccircle cx='13' cy='13' r='1.8' fill='%230b1220'/%3E%3Ccircle cx='19' cy='13' r='1.8' fill='%230b1220'/%3E%3C/svg%3E" />
    <title>ExitGhost</title>
  </head>
  <body>
    <div id="app">
      <header id="bar">
        <div class="brand">
          <h1>ExitGhost</h1>
          <p>rehearse the way out</p>
        </div>
        <label class="field">Venue
          <select id="scene"></select>
        </label>
        <label class="field">Spirits
          <select id="count">
            <option value="200">200</option>
            <option value="300">300</option>
            <option value="400">400</option>
          </select>
        </label>
        <label class="field">Seed
          <span class="seedrow">
            <input id="seed" type="number" min="0" max="4294967295" step="1" />
            <button id="reseed" type="button" title="Draw a new seed">Draw</button>
          </span>
        </label>
        <div class="spacer"></div>
        <div class="group">
          <button id="bell" type="button" class="primary">Ring the Bell</button>
          <button id="pause" type="button">Pause</button>
          <button id="reset" type="button">Reset</button>
        </div>
        <div class="group seg" role="group" aria-label="Playback speed">
          <button type="button" data-speed="1" aria-pressed="true">1x</button>
          <button type="button" data-speed="2" aria-pressed="false">2x</button>
          <button type="button" data-speed="4" aria-pressed="false">4x</button>
          <button type="button" data-speed="8" aria-pressed="false">8x</button>
        </div>
        <button id="mute" type="button" aria-pressed="false">Sound on</button>
      </header>
      <main>
        <section id="stage-wrap">
          <canvas id="stage" tabindex="0" aria-label="Venue blueprint. In editing mode use the arrow keys to move the cursor and Enter to apply the selected tool."></canvas>
          <div id="notice" role="status" hidden></div>
          <div id="toast" role="alert" hidden></div>
        </section>
        <aside id="panel" aria-label="Controls and results">
          <section class="card" id="card-tools">
            <h2>Edit the venue</h2>
            <div class="tools" role="group" aria-label="Editing tools">
              <button type="button" data-tool="wall" aria-pressed="true"><u>W</u>all</button>
              <button type="button" data-tool="erase" aria-pressed="false"><u>E</u>rase</button>
              <button type="button" data-tool="pillar" aria-pressed="false"><u>P</u>illar</button>
              <button type="button" id="undo">Undo</button>
            </div>
            <div id="exits" class="exits"></div>
            <p class="hint" id="edit-hint">Drag to draw walls. Amber walls can be erased. Cyan walls are structural.</p>
            <p class="problem" id="problem" hidden></p>
          </section>

          <section class="card" id="card-compare">
            <h2>Before and after</h2>
            <div class="row">
              <button type="button" id="pin">Pin as Before</button>
              <label class="check"><input type="checkbox" id="compare" /> Compare runs</label>
            </div>
            <p class="hint" id="before-note"></p>
          </section>

          <section class="card" id="card-oracle">
            <h2>Crystal ball</h2>
            <button type="button" id="oracle" class="accent">Consult the crystal ball</button>
            <div id="oracle-progress" hidden>
              <div class="bar"><span id="oracle-fill"></span></div>
              <button type="button" id="oracle-cancel">Cancel</button>
            </div>
            <div id="oracle-out" aria-live="polite"></div>
          </section>

          <section class="card" id="card-metrics">
            <h2>Rehearsal results</h2>
            <div id="metrics"></div>
          </section>

          <section class="card" id="card-ghost" hidden>
            <h2>Possessed spirit</h2>
            <div id="ghost"></div>
          </section>

          <section class="card">
            <h2>After the run</h2>
            <div class="row">
              <button type="button" id="afterimage" aria-pressed="false" disabled>Afterimage</button>
              <button type="button" id="share">Copy link</button>
            </div>
            <p class="hint" id="share-note"></p>
          </section>

          <section class="card legend">
            <h2>Legend</h2>
            <ul>
              <li><i class="sw structural"></i>Structural wall</li>
              <li><i class="sw partition"></i>Erasable wall</li>
              <li><i class="sw user"></i>Your wall</li>
              <li><i class="sw crowd"></i>Where spirits start</li>
              <li><i class="sw exit"></i>Exit</li>
              <li><i class="sw vortex"></i>Crimson vortex: a jam. Hatched means severe</li>
              <li><i class="sw flow"></i>Cyan lines: the open way out</li>
            </ul>
          </section>

          <p class="fine">
            ExitGhost is a design sketch and a safety lesson. It is not a certified fire or egress analysis and cannot tell you whether a real building is safe. Spirits follow the shortest route and never pick another exit when theirs is jammed.
          </p>
        </aside>
      </main>
      <div id="live" class="sr-only" aria-live="polite"></div>
    </div>
    <script type="module" src="/src/main.ts"></script>
  </body>
</html>
