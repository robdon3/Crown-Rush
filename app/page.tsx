'use client';

import { useEffect } from 'react';
import { CROWN, GLYPH } from '../src/client/icons';

function Crown({ className }: { className: string }) {
  return (
    <svg className={className} viewBox={CROWN.viewBox} aria-hidden="true">
      <path d={CROWN.body + CROWN.balls} />
    </svg>
  );
}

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
          <span className="who">Enemy</span>
          <Crown className="crownico" />
          <b id="foeCrowns">0</b>
        </div>
        <div id="clock">
          <span id="time">3:00</span>
          <small id="phaseLabel" />
        </div>
        <div className="side me">
          <span className="who">You</span>
          <b id="meCrowns">0</b>
          <Crown className="crownico" />
        </div>
        <div id="topBtns">
          <button id="btnPause" className="icon" aria-label="Pause">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path className="fill" d={GLYPH.pause} />
            </svg>
          </button>
          <button id="btnMute" className="icon" aria-label="Sound" aria-pressed="true">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path className="fill" d={GLYPH.speaker} />
              <path className="line on" d={GLYPH.waves} />
              <path className="line off" d={GLYPH.cross} />
            </svg>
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
            <span id="elixirX2">2×</span>
          </div>
        </div>
        <div id="handRow">
          <div id="nextWrap">
            <small>Next</small>
            <div id="nextCard" className="card mini plain" />
          </div>
          <div id="hand" />
        </div>
      </footer>

      <section id="menu" className="screen show">
        <div className="menuBg" />
        <div className="menuBody">
          <div className="logo">
            <Crown className="logoCrown" />
            <h1>Crown Rush</h1>
            <p className="tag">Drop cards. Win the lanes. Take their crowns.</p>
          </div>
          <button id="btnPlay" className="big">
            Play
          </button>
          <div id="skillPanel" className="skillPanel">
            <div className="skillRow">
              <span>Skill rating</span>
              <b id="skillRating">0</b>
            </div>
            <div className="skillRow">
              <span>Enemy strength</span>
              <div id="skillBar" className="skillBar">
                <div id="skillFill" />
              </div>
            </div>
            <p id="skillHint" className="skillHint">
              The enemy adapts to keep matches close.
            </p>
          </div>
          <div className="menuDeck">
            <div className="deckHead">
              <h2>Your deck</h2>
              <button id="btnDex" className="ghost">
                Card Dex
              </button>
            </div>
            <div id="deckPreview" />
            <p className="how">
              Tap a card, then tap the arena to deploy it, or drag it into place. Cards cost elixir. Every tower you
              destroy earns a crown, and destroying the king tower wins the match at once.
            </p>
          </div>
        </div>
      </section>

      <section id="dex" className="screen">
        <div className="dexBody">
          <div className="dexHead">
            <h2>Card Dex</h2>
            <p id="dexHint" className="dexHint">
              Build your 8-card deck from the collection.
            </p>
          </div>
          <div id="dexDetail" className="dexDetail" />
          <div className="dexLists">
            <h3>
              Your deck <small>8 cards</small>
            </h3>
            <div id="dexDeck" className="dexGrid" />
            <h3>Collection</h3>
            <div id="dexCollection" className="dexGrid" />
          </div>
          <div className="dexActions">
            <button id="btnDexDone" className="big">
              Done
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
            Rematch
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
            Resume
          </button>
          <button id="btnQuit" className="ghost">
            Quit match
          </button>
        </div>
      </section>
    </div>
  );
}
