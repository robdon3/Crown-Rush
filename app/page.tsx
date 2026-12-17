'use client';

import { useEffect } from 'react';

export default function Home() {
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const mod = await import('../src/client/main');
      if (!cancelled) await mod.boot();
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div id="app">
      <header id="top">
        <div className="side foe">
          <svg className="crownico" viewBox="-1.3 -1.1 2.6 2">
            <path d="M-1 .7L-1.1-.6-.5-.1 0-.9.5-.1 1.1-.6 1 .7z" />
          </svg>
          <b id="foeCrowns">0</b>
        </div>
        <div id="clock">
          <span id="time">3:00</span>
          <small id="phaseLabel">&nbsp;</small>
        </div>
        <div className="side me">
          <b id="meCrowns">0</b>
          <svg className="crownico" viewBox="-1.3 -1.1 2.6 2">
            <path d="M-1 .7L-1.1-.6-.5-.1 0-.9.5-.1 1.1-.6 1 .7z" />
          </svg>
        </div>
        <div id="topBtns">
          <button id="btnMute" className="icon" aria-label="Sound">
            AUD
          </button>
          <button id="btnPause" className="icon" aria-label="Pause">
            II
          </button>
        </div>
      </header>

      <main id="arenaWrap">
        <canvas id="arena" />
        <div id="banner" />
        <div id="hint" />
      </main>

      <footer id="bottom">
        <div id="elixirRow">
          <div id="elixirNum">
            <span id="elixirVal">5</span>
          </div>
          <div id="elixirBar">
            <div id="elixirFill" />
            <div id="elixirCost" />
            <div id="elixirTicks" />
            <span id="elixirX2">2x</span>
          </div>
        </div>
        <div id="handRow">
          <div id="nextWrap">
            <small>NEXT</small>
            <div id="nextCard" className="card mini" />
          </div>
          <div id="hand" />
        </div>
      </footer>

      <section id="menu" className="screen show">
        <div className="menuBg" />
        <div className="menuBody">
          <div className="logo">
            <svg className="logoCrown" viewBox="-1.3 -1.1 2.6 2" aria-hidden="true">
              <path d="M-1 .7L-1.1-.6-.5-.1 0-.9.5-.1 1.1-.6 1 .7z" />
            </svg>
            <h1>
              CROWN
              <br />
              RUSH
            </h1>
          </div>
          <p className="tag">Drop cards. Win the lanes. Take their crowns.</p>
          <div id="skillPanel" className="skillPanel">
            <div className="skillLabel">
              Adaptive foe · skill <b id="skillRating">—</b>
            </div>
            <div id="skillBar" className="skillBar">
              <div id="skillFill" />
            </div>
            <p id="skillHint" className="skillHint">
              Difficulty adjusts to keep matches close.
            </p>
          </div>
          <button id="btnPlay" className="big">
            PLAY
          </button>
          <button id="btnDex" className="ghost">
            Card Dex / Deck
          </button>
          <div id="deckPreview" />
          <p className="how">
            Tap a card then tap the arena to deploy — or drag. Cards cost elixir. Destroy towers &mdash; a king kill wins
            instantly.
          </p>
        </div>
      </section>

      <section id="dex" className="screen">
        <div className="dexBody">
          <h2>Card Dex</h2>
          <p id="dexHint" className="dexHint">
            Build your 8-card deck from the collection.
          </p>
          <h3>
            Active deck <small>(8)</small>
          </h3>
          <div id="dexDeck" className="dexGrid" />
          <h3>Collection</h3>
          <div id="dexCollection" className="dexGrid" />
          <div className="dexActions">
            <button id="btnDexDone" className="big">
              DONE
            </button>
            <button id="btnDexBack" className="ghost">
              Back
            </button>
          </div>
        </div>
      </section>

      <section id="result" className="screen">
        <div className="resBody">
          <div id="resTitle">VICTORY</div>
          <div id="resCrowns" />
          <div id="resStats" />
          <div id="resSkill" className="resSkill" />
          <button id="btnRematch" className="big">
            REMATCH
          </button>
          <button id="btnMenu" className="ghost">
            Menu
          </button>
        </div>
      </section>

      <section id="pause" className="screen">
        <div className="resBody">
          <div id="pauseTitle">PAUSED</div>
          <button id="btnResume" className="big">
            RESUME
          </button>
          <button id="btnQuit" className="ghost">
            Quit match
          </button>
        </div>
      </section>
    </div>
  );
}
