<script lang="ts">
  import { onDestroy, onMount, tick } from 'svelte';
  import type { IslandController, IslandStats } from './lib/scene/createDreamIsland';
  import { WISH_TEXT } from './lib/scene/config';

  let canvasEl = $state<HTMLCanvasElement>();
  let infoButtonEl = $state<HTMLButtonElement>();
  let closeButtonEl = $state<HTMLButtonElement>();
  let controller: IslandController | null = null;

  let phase = $state<'loading' | 'ready' | 'error'>('loading');
  let loaderPresent = $state(true);
  let loaderLeaving = $state(false);
  let loaderMessage = $state('Готовим открытку…');
  let errorMessage = $state('');
  let autoRotate = $state(true);
  let night = $state(false);
  let coarsePointer = $state(false);
  let stats = $state<IslandStats | null>(null);
  let infoOpen = $state(false);
  let infoStats = $state<IslandStats | null>(null);

  let alive = true;
  let loaderTimer: ReturnType<typeof setTimeout> | undefined;
  let infoTimer: ReturnType<typeof setInterval> | undefined;

  const nextFrame = (): Promise<void> =>
    new Promise((resolve) => {
      requestAnimationFrame(() => setTimeout(resolve, 0));
    });

  const numberFormat = new Intl.NumberFormat('ru-RU');

  function fmt(value: number): string {
    return numberFormat.format(value);
  }

  function formatRatio(value: number): string {
    return value.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
  }

  const qualityLabel = $derived(
    infoStats ? (infoStats.qualityTier === 'high' ? 'Высокое' : infoStats.qualityTier === 'balanced' ? 'Баланс' : 'Экономное') : '—',
  );
  const lightingLabel = $derived(infoStats ? (infoStats.timeOfDay === 'night' ? 'Лунная ночь' : 'Солнечный день') : '—');

  async function boot(): Promise<void> {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    autoRotate = !reduced;

    await nextFrame();
    loaderMessage = 'Собираем остров, сажаем пальмы…';
    await nextFrame();

    try {
      const module = await import('./lib/scene/createDreamIsland');
      loaderMessage = 'Расставляем цветы и зажигаем огни…';
      await nextFrame();

      if (!canvasEl) return;
      const ctrl = await module.createDreamIsland({
        canvas: canvasEl,
        reducedMotion: reduced,
        onContextLost: () => {
          if (!alive) return;
          phase = 'error';
          loaderPresent = false;
          errorMessage =
            'Связь с 3D-графикой ненадолго прервалась. Обновите страницу — и остров снова появится перед вами.';
        },
        onError: () => {
          if (!alive) return;
          phase = 'error';
          loaderPresent = false;
          errorMessage =
            'Не удалось запустить 3D-графику. Откройте открытку в современном браузере с поддержкой WebGL.';
        },
      });

      if (!alive) {
        ctrl.dispose();
        return;
      }

      controller = ctrl;
      ctrl.setAutoRotate(autoRotate);
      stats = ctrl.getStats();
      infoStats = stats;
      phase = 'ready';
      loaderLeaving = true;
      loaderTimer = setTimeout(() => {
        loaderPresent = false;
      }, 720);
    } catch (error) {
      console.error('[dream-island] failed to start', error);
      if (!alive) return;
      phase = 'error';
      loaderPresent = false;
      errorMessage =
        'Не удалось запустить 3D-графику. Попробуйте обновить страницу или открыть открытку в другом браузере.';
    }
  }

  onMount(() => {
    const coarseQuery = window.matchMedia('(pointer: coarse)');
    const updatePointer = (): void => {
      coarsePointer = coarseQuery.matches;
    };
    updatePointer();
    coarseQuery.addEventListener('change', updatePointer);
    void boot();

    return () => {
      coarseQuery.removeEventListener('change', updatePointer);
    };
  });

  onDestroy(() => {
    alive = false;
    if (loaderTimer) clearTimeout(loaderTimer);
    if (infoTimer) clearInterval(infoTimer);
    controller?.dispose();
    controller = null;
  });

  function toggleAutoRotate(): void {
    autoRotate = !autoRotate;
    controller?.setAutoRotate(autoRotate);
  }

  function setTimeOfDay(mode: 'day' | 'night'): void {
    if ((mode === 'night') === night) return;
    night = mode === 'night';
    controller?.setTimeOfDay(mode);
    if (controller) {
      const fresh = controller.getStats();
      stats = fresh;
      if (infoOpen) infoStats = fresh;
    }
  }

  function resetView(): void {
    controller?.resetView();
    if (controller) {
      stats = controller.getStats();
      if (infoOpen) infoStats = stats;
    }
  }

  async function openInfo(): Promise<void> {
    infoStats = controller?.getStats() ?? stats;
    infoOpen = true;
    if (infoTimer) clearInterval(infoTimer);
    infoTimer = setInterval(() => {
      if (!controller) return;
      const fresh = controller.getStats();
      infoStats = fresh;
      stats = fresh;
    }, 900);
    await tick();
    closeButtonEl?.focus();
  }

  function closeInfo(): void {
    infoOpen = false;
    if (infoTimer) {
      clearInterval(infoTimer);
      infoTimer = undefined;
    }
    infoButtonEl?.focus();
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape' && infoOpen) {
      event.preventDefault();
      closeInfo();
      return;
    }
    if (!infoOpen && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'n') {
      setTimeOfDay(night ? 'day' : 'night');
    }
  }

  function reload(): void {
    window.location.reload();
  }
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<main class={['app', phase === 'ready' && 'is-ready', night && 'is-night'].filter(Boolean).join(' ')}>
  <div class="stage">
    <canvas
      bind:this={canvasEl}
      id="island-canvas"
      class="stage__canvas"
      tabindex="0"
      data-testid="island-canvas"
      aria-label="Интерактивная 3D-модель острова мечты. Потяните мышью или пальцем, чтобы повернуть остров, колесом или щипком — чтобы приблизить. Щипок над яхтой делает её центром вращения."
      aria-describedby="controls-hint"
    ></canvas>
    <div class="veil veil--top" aria-hidden="true"></div>
    <div class="veil veil--bottom" aria-hidden="true"></div>
  </div>

  <header class="wish">
    <p class="wish__eyebrow">
      <span class="wish__rule" aria-hidden="true"></span>
      <span class="wish__spark" aria-hidden="true">✦</span>
      <span>открытка для тебя</span>
      <span class="wish__spark" aria-hidden="true">✦</span>
      <span class="wish__rule" aria-hidden="true"></span>
    </p>
    <h1 class="wish__title" aria-label={WISH_TEXT} data-testid="wish-title">
      <span class="wish__line">Пусть в этом году твоя <em>заветная мечта</em></span>{' '}
      <span class="wish__line">наконец обретёт <em>свой берег</em></span>
    </h1>
  </header>

  <footer class="dock" aria-label="Управление островом" inert={phase !== 'ready'}>
    <div class="dock__meta">
      <p class="dock__hint" id="controls-hint">
        {#if coarsePointer}
          Потяните — повернуть · Щипок — приблизить
        {:else}
          Потяните — повернуть · Колесо — приблизить
        {/if}
      </p>
      <div class="mode-switch" role="group" aria-label="Время суток">
        <button
          type="button"
          class={night ? 'mode-btn' : 'mode-btn is-active'}
          aria-pressed={!night}
          aria-label="День"
          title="День"
          onclick={() => setTimeOfDay('day')}
          data-testid="mode-day"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <circle cx="12" cy="12" r="3.9" />
            <path d="M12 3.2v2.2M12 18.6v2.2M3.2 12h2.2M18.6 12h2.2M5.8 5.8l1.6 1.6M16.6 16.6l1.6 1.6M18.2 5.8l-1.6 1.6M7.4 16.6l-1.6 1.6" />
          </svg>
          <span class="mode-btn__label">День</span>
        </button>
        <button
          type="button"
          class={night ? 'mode-btn is-active' : 'mode-btn'}
          aria-pressed={night}
          aria-label="Ночь"
          title="Ночь"
          onclick={() => setTimeOfDay('night')}
          data-testid="mode-night"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M20.2 14.7A8.5 8.5 0 0 1 9.3 3.8a8.6 8.6 0 1 0 10.9 10.9Z" />
          </svg>
          <span class="mode-btn__label">Ночь</span>
        </button>
      </div>
    </div>
    <span class="dock__divider" aria-hidden="true"></span>
    <div class="dock__buttons">
      <button
        type="button"
        class={autoRotate ? 'btn is-on' : 'btn'}
        aria-pressed={autoRotate}
        onclick={toggleAutoRotate}
        data-testid="toggle-rotate"
        title={autoRotate ? 'Остановить автоповорот' : 'Включить автоповорот'}
      >
        <svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M20 12a8 8 0 1 1-2.34-5.66" />
          <path d="M20 4.2v4.4h-4.4" />
        </svg>
        <span class="btn__label">Автоповорот</span>
      </button>
      <button
        type="button"
        class="btn"
        onclick={resetView}
        data-testid="reset-view"
        title="Вернуть исходный ракурс"
      >
        <svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="6.2" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
          <path d="M12 2.6v3.1M12 18.3v3.1M2.6 12h3.1M18.3 12h3.1" />
        </svg>
        <span class="btn__label">Сбросить ракурс</span>
      </button>
      <button
        type="button"
        bind:this={infoButtonEl}
        class="btn btn--round"
        onclick={openInfo}
        aria-haspopup="dialog"
        aria-expanded={infoOpen}
        aria-label="Об острове в цифрах"
        data-testid="open-info"
        title="Об острове в цифрах"
      >
        <svg class="btn__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <circle cx="12" cy="12" r="8.3" />
          <path d="M12 10.8v5.1" />
          <circle cx="12" cy="7.9" r="1" fill="currentColor" stroke="none" />
        </svg>
      </button>
    </div>
  </footer>

  {#if loaderPresent}
    <div class={loaderLeaving ? 'loader loader--leaving' : 'loader'} data-testid="loader" role="status" aria-live="polite">
      <div class="loader__inner">
        <svg class="loader__emblem" viewBox="0 0 96 96" aria-hidden="true">
          <circle cx="48" cy="48" r="45" fill="rgba(255,250,240,.72)" stroke="rgba(255,255,255,.95)" stroke-width="1.5" />
          <g class="loader__rays" stroke="#d2a04b" stroke-width="2" stroke-linecap="round">
            <path d="M48 15v6.5M48 74.5V81M15 48h6.5M74.5 48H81M24.7 24.7l4.6 4.6M66.7 66.7l4.6 4.6M71.3 24.7l-4.6 4.6M29.3 66.7l-4.6 4.6" />
          </g>
          <circle cx="48" cy="47" r="12.5" fill="#f1ba51" />
          <path d="M21 59c6.5-8 14.5-11.5 23.5-9 5.5-3.6 13.5-1.6 18.2 4.7 2.6 3.5 4.3 6.9 5.3 10.2" fill="none" stroke="#1c7e90" stroke-width="3" stroke-linecap="round" />
          <path d="M17 69.5c9.5-2.8 18.3-2.8 27.7 0s18.3 2.8 29.3 0" fill="none" stroke="#1c7e90" stroke-width="3" stroke-linecap="round" />
        </svg>
        <p class="loader__eyebrow">открытка-пожелание</p>
        <p class="loader__title">Остров мечты</p>
        <p class="loader__msg">{loaderMessage}</p>
        <div class="loader__progress" aria-hidden="true"><span></span></div>
      </div>
    </div>
  {/if}

  {#if phase === 'error'}
    <div class="error" role="alert" data-testid="error">
      <div class="error__card">
        <p class="loader__eyebrow">остров мечты</p>
        <h2>Не удалось открыть открытку</h2>
        <p>{errorMessage || 'Похоже, браузер не поддерживает WebGL. Попробуйте открыть открытку в современном браузере.'}</p>
        <button type="button" class="error__retry" onclick={reload}>Попробовать снова</button>
      </div>
    </div>
  {/if}

  {#if infoOpen && infoStats}
    <div class="sheet-backdrop" role="presentation" onclick={closeInfo} data-testid="info-backdrop"></div>
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="info-heading" data-testid="info-sheet">
      <button type="button" bind:this={closeButtonEl} class="sheet__close" onclick={closeInfo} aria-label="Закрыть окно" data-testid="close-info">
        <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true">
          <path d="M3 3l10 10M13 3L3 13" />
        </svg>
      </button>
      <p class="sheet__eyebrow">остров в деталях</p>
      <h2 id="info-heading" class="sheet__title">Мечта в цифрах</h2>
      <p class="sheet__lead">
        Весь остров рождается из кода прямо в вашем браузере: ни одной внешней 3D-модели или тяжёлой текстуры.
      </p>

      <div class="stats" aria-label="Элементы острова">
        <div class="stat"><span class="stat__value">{fmt(infoStats.counts.trees)}</span><span class="stat__label">деревьев</span></div>
        <div class="stat"><span class="stat__value">{fmt(infoStats.counts.palms)}</span><span class="stat__label">пальм</span></div>
        <div class="stat"><span class="stat__value">{fmt(infoStats.counts.flowers)}</span><span class="stat__label">цветов</span></div>
        <div class="stat"><span class="stat__value">{fmt(infoStats.counts.fish)}</span><span class="stat__label">рыбок</span></div>
        <div class="stat"><span class="stat__value">{fmt(infoStats.counts.bushes)}</span><span class="stat__label">кустов</span></div>
        <div class="stat"><span class="stat__value">{fmt(infoStats.counts.stones)}</span><span class="stat__label">камней на тропах</span></div>
      </div>

      <div class="tech" aria-label="Производительность">
        <div class="tech__row"><span>Треугольники в кадре</span><b>{fmt(infoStats.triangles)}</b></div>
        <div class="tech__row"><span>Вызовы отрисовки</span><b>{fmt(infoStats.drawCalls)}</b></div>
        <div class="tech__row"><span>Освещение</span><b>{lightingLabel}</b></div>
        <div class="tech__row"><span>Режим качества</span><b>{qualityLabel} · ×{formatRatio(infoStats.pixelRatio)}</b></div>
        <div class="tech__row"><span>Карта теней</span><b>{infoStats.shadowMapSize} px · статичная</b></div>
      </div>

      <p class="sheet__foot">
        Тени считаются один раз, листва и цветы собраны в инстансы, а разрешение экрана само снижается, если кадры
        начинают проседать. Солнце и луна на панели переключают день и ночь (или клавиша N). Поворачивайте остров
        мышью или пальцем, приближайте колесом или щипком; щипок над яхтой делает её центром вращения и позволяет
        спуститься почти к самой воде. Сдвигайте ракурс правой кнопкой мыши или двумя пальцами; с клавиатуры
        работают стрелки и клавиши «+» / «−».
      </p>
    </div>
  {/if}
</main>

<style>
  .app {
    --ink: #123d4d;
    --ink-soft: rgba(18, 61, 77, 0.68);
    --gold: #b27a3c;
    --cream: #fbf4e5;
    --title-color: #103b4b;
    --title-em: #a3672c;
    --title-shadow:
      0 1px 0 rgba(255, 251, 240, 0.7),
      0 16px 44px rgba(255, 246, 225, 0.6);
    --eyebrow-color: #8c6c46;
    --eyebrow-shadow: 0 1px 0 rgba(255, 251, 241, 0.65);
    --spark-color: #bf8e49;
    --rule-gradient: linear-gradient(90deg, transparent, rgba(148, 113, 71, 0.62));
    --veil-top: linear-gradient(180deg, rgba(251, 244, 229, 0) 0%, rgba(251, 244, 229, 0) 100%);
    --veil-bottom: linear-gradient(0deg, rgba(6, 42, 67, 0.32) 0%, rgba(6, 42, 67, 0.09) 48%, transparent 100%);
    --dock-bg: rgba(252, 247, 237, 0.78);
    --dock-border: rgba(255, 255, 255, 0.74);
    --dock-hint: rgba(16, 59, 75, 0.72);
    --dock-divider: linear-gradient(transparent, rgba(21, 70, 91, 0.22), transparent);
    --dock-shadow:
      0 14px 40px rgba(9, 55, 83, 0.2),
      0 2px 8px rgba(9, 55, 83, 0.1),
      inset 0 1px 0 rgba(255, 255, 255, 0.86);
    --btn-hover: rgba(18, 84, 106, 0.08);
    --btn-active-bg: rgba(31, 125, 146, 0.12);
    --btn-active-color: #0e5e73;
    --btn-active-border: rgba(24, 119, 142, 0.16);
    --btn-active-icon: #158098;
    --chip-bg: rgba(255, 255, 255, 0.45);
    --chip-hover: rgba(255, 255, 255, 0.82);
    --chip-border: rgba(20, 76, 98, 0.1);
    --focus-ring: #1b7e96;
    --mode-bg: rgba(18, 84, 106, 0.08);
    --mode-border: rgba(20, 76, 98, 0.08);
    --mode-active-bg: rgba(255, 255, 255, 0.94);
    --mode-active-color: #0f4e64;
    --mode-active-shadow: 0 2px 8px rgba(10, 45, 65, 0.12);
    position: relative;
    width: 100%;
    height: 100dvh;
    overflow: hidden;
    isolation: isolate;
    color: var(--ink);
    user-select: none;
    background: linear-gradient(180deg, #86c9e8 0%, #cdecf2 48%, #56b5d4 68%, #1689b3 100%);
  }

  .app.is-night {
    --ink: #f2ebdc;
    --ink-soft: rgba(242, 235, 220, 0.7);
    --title-color: #f6efdf;
    --title-em: #f0c477;
    --title-shadow:
      0 2px 26px rgba(0, 0, 0, 0.55),
      0 1px 0 rgba(0, 0, 0, 0.3);
    --eyebrow-color: #dfc493;
    --eyebrow-shadow: 0 1px 10px rgba(0, 0, 0, 0.45);
    --spark-color: #f0c477;
    --rule-gradient: linear-gradient(90deg, transparent, rgba(224, 197, 147, 0.55));
    --veil-top: linear-gradient(
      180deg,
      rgba(3, 8, 20, 0.88) 0%,
      rgba(5, 12, 30, 0.66) 26%,
      rgba(6, 16, 38, 0.22) 62%,
      rgba(6, 16, 38, 0) 100%
    );
    --veil-bottom: linear-gradient(0deg, rgba(1, 6, 16, 0.65) 0%, rgba(1, 6, 16, 0.2) 48%, transparent 100%);
    --dock-bg: rgba(15, 26, 46, 0.75);
    --dock-border: rgba(196, 214, 255, 0.16);
    --dock-hint: rgba(231, 234, 243, 0.72);
    --dock-divider: linear-gradient(transparent, rgba(210, 224, 255, 0.2), transparent);
    --dock-shadow:
      0 16px 46px rgba(0, 0, 0, 0.42),
      0 2px 8px rgba(0, 0, 0, 0.24),
      inset 0 1px 0 rgba(255, 255, 255, 0.1);
    --btn-hover: rgba(255, 255, 255, 0.08);
    --btn-active-bg: rgba(240, 197, 116, 0.16);
    --btn-active-color: #ffe2a7;
    --btn-active-border: rgba(240, 197, 116, 0.25);
    --btn-active-icon: #f5cf86;
    --chip-bg: rgba(255, 255, 255, 0.06);
    --chip-hover: rgba(255, 255, 255, 0.14);
    --chip-border: rgba(210, 224, 255, 0.14);
    --focus-ring: #f1ca82;
    --mode-bg: rgba(255, 255, 255, 0.07);
    --mode-border: rgba(210, 224, 255, 0.1);
    --mode-active-bg: rgba(240, 197, 116, 0.92);
    --mode-active-color: #162740;
    --mode-active-shadow: 0 2px 10px rgba(0, 0, 0, 0.3);
  }

  .stage {
    position: absolute;
    inset: 0;
  }

  .stage__canvas {
    display: block;
    width: 100%;
    height: 100%;
    touch-action: none;
    cursor: grab;
    outline: none;
    background: transparent;
  }

  .stage__canvas:active {
    cursor: grabbing;
  }

  .stage__canvas:focus-visible {
    outline: 2px solid rgba(255, 248, 232, 0.95);
    outline-offset: -5px;
  }

  .veil {
    position: absolute;
    pointer-events: none;
  }

  .veil--top {
    inset: 0 0 auto 0;
    height: min(42vh, 400px);
    background: var(--veil-top);
    transition: background 1.5s ease;
  }

  .veil--bottom {
    inset: auto 0 0 0;
    height: 25vh;
    background: var(--veil-bottom);
    transition: background 1.5s ease;
  }

  .wish {
    position: absolute;
    top: 0;
    left: 50%;
    z-index: 5;
    width: min(1120px, calc(100% - 32px));
    padding-top: calc(clamp(18px, 3.2vh, 38px) + env(safe-area-inset-top, 0px));
    text-align: center;
    pointer-events: none;
    opacity: 0;
    transform: translate(-50%, -10px);
    transition:
      opacity 1.1s ease 0.12s,
      transform 1.1s cubic-bezier(0.2, 0.7, 0.2, 1) 0.12s;
  }

  .is-ready .wish {
    opacity: 1;
    transform: translate(-50%, 0);
  }

  .wish__eyebrow {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    margin: 0 0 clamp(8px, 1.2vh, 14px);
    font-family: 'Manrope', 'Segoe UI', sans-serif;
    font-size: clamp(9px, 0.78vw, 11px);
    font-weight: 600;
    letter-spacing: 0.34em;
    line-height: 1;
    text-transform: uppercase;
    color: var(--eyebrow-color);
    text-shadow: var(--eyebrow-shadow);
    transition:
      color 1.4s ease,
      text-shadow 1.4s ease;
  }

  .wish__rule {
    width: clamp(22px, 4vw, 54px);
    height: 1px;
    background: var(--rule-gradient);
    transition: background 1.4s ease;
  }

  .wish__rule:last-child {
    transform: scaleX(-1);
  }

  .wish__spark {
    font-size: 0.84em;
    line-height: 1;
    letter-spacing: 0;
    color: var(--spark-color);
    transition: color 1.4s ease;
    transform: translateY(-0.04em);
  }

  .wish__title {
    margin: 0;
    font-family: 'Cormorant Garamond', 'Times New Roman', Georgia, serif;
    font-weight: 500;
    font-size: clamp(27px, 4.05vw, 57px);
    line-height: 1.02;
    letter-spacing: -0.006em;
    color: var(--title-color);
    text-wrap: balance;
    text-shadow: var(--title-shadow);
    transition:
      color 1.4s ease,
      text-shadow 1.4s ease;
  }

  .wish__line {
    display: block;
  }

  .wish__title em {
    padding-right: 0.04em;
    font-style: italic;
    font-weight: 600;
    color: var(--title-em);
    transition: color 1.4s ease;
  }

  .dock {
    position: absolute;
    left: 50%;
    bottom: calc(16px + env(safe-area-inset-bottom, 0px));
    z-index: 6;
    display: flex;
    align-items: center;
    gap: 12px;
    width: max-content;
    max-width: calc(100% - 24px);
    padding: 8px 10px 8px 18px;
    border: 1px solid var(--dock-border);
    border-radius: 999px;
    color: var(--ink);
    background: var(--dock-bg);
    box-shadow: var(--dock-shadow);
    -webkit-backdrop-filter: blur(16px) saturate(1.2);
    backdrop-filter: blur(16px) saturate(1.2);
    opacity: 0;
    pointer-events: none;
    transform: translate(-50%, 12px);
    transition:
      opacity 0.8s ease 0.32s,
      transform 0.8s cubic-bezier(0.2, 0.7, 0.2, 1) 0.32s,
      background-color 1.4s ease,
      border-color 1.4s ease,
      box-shadow 1.4s ease,
      color 1.4s ease;
  }

  .is-ready .dock {
    opacity: 1;
    pointer-events: auto;
    transform: translate(-50%, 0);
  }

  .dock__meta {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .dock__hint {
    margin: 0;
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.3;
    letter-spacing: 0.005em;
    white-space: nowrap;
    color: var(--dock-hint);
    transition: color 1.4s ease;
  }

  .dock__divider {
    width: 1px;
    height: 22px;
    background: var(--dock-divider);
    transition: background 1.4s ease;
  }

  .mode-switch {
    display: inline-flex;
    align-items: center;
    gap: 2px;
    padding: 3px;
    border-radius: 999px;
    background: var(--mode-bg);
    box-shadow: inset 0 0 0 1px var(--mode-border);
    transition:
      background-color 1.4s ease,
      box-shadow 1.4s ease;
  }

  .mode-btn {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    min-height: 30px;
    padding: 6px 10px;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: transparent;
    color: var(--ink-soft);
    font-size: 11.5px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 0.3s ease,
      color 0.3s ease,
      box-shadow 0.3s ease;
  }

  .mode-btn svg {
    flex: none;
    width: 14px;
    height: 14px;
  }

  .mode-btn:hover {
    color: var(--ink);
  }

  .mode-btn.is-active {
    background: var(--mode-active-bg);
    color: var(--mode-active-color);
    box-shadow: var(--mode-active-shadow);
  }

  .mode-btn:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .dock__buttons {
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .btn {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-height: 38px;
    padding: 8px 13px;
    border: 0;
    border-radius: 999px;
    appearance: none;
    background: transparent;
    color: var(--ink);
    font-size: 12.5px;
    font-weight: 600;
    line-height: 1;
    white-space: nowrap;
    cursor: pointer;
    touch-action: manipulation;
    transition:
      background-color 0.25s ease,
      color 0.25s ease,
      transform 0.25s ease,
      box-shadow 0.25s ease;
  }

  .btn:hover {
    background: var(--btn-hover);
  }

  .btn:active {
    transform: translateY(1px) scale(0.985);
  }

  .btn:focus-visible {
    outline: 2px solid var(--focus-ring);
    outline-offset: 2px;
  }

  .btn__icon {
    flex: none;
    width: 17px;
    height: 17px;
  }

  .btn.is-on {
    background: var(--btn-active-bg);
    color: var(--btn-active-color);
    box-shadow: inset 0 0 0 1px var(--btn-active-border);
  }

  .btn.is-on .btn__icon {
    color: var(--btn-active-icon);
  }

  .btn--round {
    justify-content: center;
    width: 38px;
    padding: 0;
    background: var(--chip-bg);
    box-shadow: inset 0 0 0 1px var(--chip-border);
  }

  .btn--round:hover {
    background: var(--chip-hover);
  }

  .loader {
    position: absolute;
    inset: 0;
    z-index: 20;
    display: grid;
    place-items: center;
    padding: 24px;
    background: radial-gradient(120% 90% at 50% 18%, #fdf7e9 0%, #f1f5ed 38%, #c9e9f0 72%, #8ed3e6 100%);
    opacity: 1;
    transition:
      opacity 0.66s ease,
      visibility 0.66s ease;
  }

  .loader--leaving {
    visibility: hidden;
    opacity: 0;
    pointer-events: none;
  }

  .loader__inner {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
    transform: translateY(-2vh);
  }

  .loader__emblem {
    width: 92px;
    height: 92px;
    margin-bottom: 22px;
    filter: drop-shadow(0 10px 24px rgba(30, 105, 132, 0.18));
  }

  .loader__rays {
    transform-origin: 48px 48px;
    animation: raysSpin 26s linear infinite;
  }

  .loader__eyebrow {
    margin: 0 0 10px;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.32em;
    text-transform: uppercase;
    color: #94764e;
  }

  .loader__title {
    margin: 0;
    font-family: 'Cormorant Garamond', 'Times New Roman', Georgia, serif;
    font-size: clamp(44px, 6vw, 74px);
    font-style: italic;
    font-weight: 500;
    line-height: 1;
    letter-spacing: -0.01em;
    color: #123d4d;
  }

  .loader__msg {
    min-height: 1.4em;
    margin: 16px 0 18px;
    font-size: 12.5px;
    font-weight: 500;
    line-height: 1.4;
    letter-spacing: 0.02em;
    color: rgba(18, 61, 77, 0.66);
  }

  .loader__progress {
    position: relative;
    width: 148px;
    height: 2px;
    overflow: hidden;
    border-radius: 2px;
    background: rgba(18, 61, 77, 0.14);
  }

  .loader__progress span {
    position: absolute;
    inset: 0;
    width: 45%;
    border-radius: inherit;
    background: linear-gradient(90deg, rgba(178, 122, 60, 0), #b27a3c 40%, #d8a255 70%, rgba(216, 162, 85, 0));
    animation: loaderSlide 1.5s cubic-bezier(0.5, 0, 0.2, 1) infinite;
  }

  .error {
    position: absolute;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    padding: 24px;
    background: rgba(236, 246, 244, 0.84);
    -webkit-backdrop-filter: blur(10px);
    backdrop-filter: blur(10px);
  }

  .error__card {
    max-width: 460px;
    padding: 34px 32px;
    border: 1px solid rgba(255, 255, 255, 0.85);
    border-radius: 28px;
    background: rgba(253, 249, 240, 0.95);
    box-shadow: 0 30px 80px rgba(8, 52, 78, 0.22);
    text-align: center;
  }

  .error__card h2 {
    margin: 4px 0 12px;
    font-family: 'Cormorant Garamond', 'Times New Roman', Georgia, serif;
    font-size: clamp(30px, 5vw, 38px);
    font-weight: 500;
    line-height: 1.05;
    color: #123d4d;
  }

  .error__card p:not(.loader__eyebrow) {
    margin: 0 0 22px;
    font-size: 14px;
    line-height: 1.6;
    color: rgba(18, 61, 77, 0.72);
  }

  .error__retry {
    padding: 12px 22px;
    border: 0;
    border-radius: 999px;
    background: #176f88;
    color: #fff7e8;
    font-size: 13px;
    font-weight: 600;
    cursor: pointer;
  }

  .error__retry:hover {
    background: #0f6078;
  }

  .error__retry:focus-visible {
    outline: 2px solid #123d4d;
    outline-offset: 3px;
  }

  .sheet-backdrop {
    position: absolute;
    inset: 0;
    z-index: 28;
    background: rgba(8, 44, 66, 0.28);
    -webkit-backdrop-filter: blur(4px);
    backdrop-filter: blur(4px);
    animation: fadeIn 0.3s ease both;
  }

  .sheet {
    position: absolute;
    top: 50%;
    left: 50%;
    z-index: 29;
    width: min(560px, calc(100% - 28px));
    max-height: min(84dvh, 740px);
    padding: clamp(22px, 3vw, 36px);
    overflow: auto;
    border: 1px solid rgba(255, 255, 255, 0.85);
    border-radius: 28px;
    background: rgba(252, 247, 237, 0.96);
    box-shadow:
      0 34px 90px rgba(4, 38, 58, 0.32),
      inset 0 1px 0 #fff;
    color: var(--ink);
    transform: translate(-50%, -50%);
    -webkit-backdrop-filter: blur(18px);
    backdrop-filter: blur(18px);
    user-select: text;
    overscroll-behavior: contain;
    animation: sheetIn 0.42s cubic-bezier(0.2, 0.75, 0.2, 1) both;
  }

  .sheet__close {
    position: absolute;
    top: 14px;
    right: 14px;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 50%;
    background: rgba(18, 70, 92, 0.07);
    color: var(--ink);
    cursor: pointer;
    transition: background-color 0.2s ease;
  }

  .sheet__close:hover {
    background: rgba(18, 70, 92, 0.14);
  }

  .sheet__close:focus-visible {
    outline: 2px solid #1b7e96;
    outline-offset: 2px;
  }

  .sheet__eyebrow {
    margin: 0 0 6px;
    font-size: 10px;
    font-weight: 600;
    line-height: 1.4;
    letter-spacing: 0.3em;
    text-transform: uppercase;
    color: #9b774c;
  }

  .sheet__title {
    margin: 0 24px 10px 0;
    font-family: 'Cormorant Garamond', 'Times New Roman', Georgia, serif;
    font-size: clamp(32px, 4vw, 42px);
    font-weight: 500;
    line-height: 1;
    color: #123d4d;
  }

  .sheet__lead {
    margin: 0 0 20px;
    font-size: 13px;
    line-height: 1.6;
    color: rgba(18, 61, 77, 0.72);
  }

  .stats {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 8px;
    margin-bottom: 18px;
  }

  .stat {
    display: flex;
    flex-direction: column;
    gap: 3px;
    padding: 12px 12px 10px;
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.56);
    box-shadow: inset 0 0 0 1px rgba(15, 72, 94, 0.08);
  }

  .stat__value {
    font-family: 'Cormorant Garamond', 'Times New Roman', Georgia, serif;
    font-size: 30px;
    font-weight: 600;
    line-height: 1;
    color: #12495d;
    font-variant-numeric: tabular-nums;
  }

  .stat__label {
    font-size: 10.5px;
    font-weight: 600;
    line-height: 1.3;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: rgba(18, 61, 77, 0.55);
  }

  .tech {
    margin-bottom: 16px;
    padding: 4px 0;
    border-top: 1px solid rgba(18, 61, 77, 0.12);
    border-bottom: 1px solid rgba(18, 61, 77, 0.12);
  }

  .tech__row {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 16px;
    padding: 8px 0;
    font-size: 12.5px;
    line-height: 1.4;
    color: rgba(18, 61, 77, 0.68);
  }

  .tech__row + .tech__row {
    border-top: 1px dashed rgba(18, 61, 77, 0.1);
  }

  .tech__row b {
    font-weight: 600;
    color: #123d4d;
    text-align: right;
    font-variant-numeric: tabular-nums;
  }

  .sheet__foot {
    margin: 0;
    font-size: 11.5px;
    line-height: 1.6;
    color: rgba(18, 61, 77, 0.56);
  }

  @keyframes raysSpin {
    to {
      transform: rotate(360deg);
    }
  }

  @keyframes loaderSlide {
    0% {
      transform: translateX(-110%);
    }
    100% {
      transform: translateX(330%);
    }
  }

  @keyframes fadeIn {
    from {
      opacity: 0;
    }
    to {
      opacity: 1;
    }
  }

  @keyframes sheetIn {
    from {
      opacity: 0;
      transform: translate(-50%, -46%) scale(0.97);
    }
    to {
      opacity: 1;
      transform: translate(-50%, -50%) scale(1);
    }
  }

  @media (max-width: 980px) {
    .veil--top {
      height: min(42vh, 370px);
    }

    .wish {
      width: calc(100% - 28px);
      padding-top: calc(clamp(16px, 3vh, 28px) + env(safe-area-inset-top, 0px));
    }

    .wish__title {
      font-size: clamp(25px, 4.4vw, 40px);
    }

    .dock {
      flex-direction: column;
      gap: 2px;
      padding: 6px 9px;
      border-radius: 26px;
    }

    .dock__meta {
      flex-wrap: wrap;
      justify-content: center;
      gap: 7px;
      width: 100%;
      padding: 1px 4px 0;
    }

    .dock__divider {
      display: none;
    }

    .mode-btn__label {
      display: none;
    }

    .mode-btn {
      padding: 6px 8px;
    }

    .mode-switch {
      padding: 2px;
    }

    .dock__hint {
      padding: 0;
      font-size: 10.5px;
      line-height: 1.3;
      text-align: center;
      white-space: nowrap;
      color: var(--dock-hint);
    }
  }

  @media (max-width: 720px) {
    .wish {
      width: calc(100% - 24px);
    }

    .wish__eyebrow {
      gap: 8px;
      margin-bottom: 9px;
      font-size: 8.5px;
      letter-spacing: 0.28em;
    }

    .wish__rule {
      width: 24px;
    }

    .wish__title {
      font-size: clamp(25px, 7.1vw, 36px);
      line-height: 0.99;
    }

    .veil--top {
      height: min(43vh, 350px);
    }

    .stats {
      gap: 6px;
    }

    .stat {
      padding: 10px 10px 9px;
      border-radius: 14px;
    }

    .stat__value {
      font-size: 27px;
    }

    .stat__label {
      font-size: 9.5px;
      letter-spacing: 0.04em;
    }

    .sheet {
      border-radius: 24px;
      padding: 22px 18px 20px;
    }

    .sheet__title {
      font-size: 34px;
    }
  }

  @media (max-width: 420px) {
    .dock {
      bottom: calc(10px + env(safe-area-inset-bottom, 0px));
      max-width: calc(100% - 16px);
    }

    .dock__meta {
      gap: 6px;
    }

    .dock__hint {
      font-size: 10px;
    }

    .mode-btn {
      min-height: 28px;
      padding: 5px 7px;
    }

    .mode-btn svg {
      width: 13px;
      height: 13px;
    }

    .btn {
      gap: 6px;
      min-height: 36px;
      padding: 7px 10px;
      font-size: 12px;
    }

    .btn__icon {
      width: 16px;
      height: 16px;
    }

    .btn--round {
      width: 36px;
      padding: 0;
    }
  }

  @media (max-width: 350px) {
    .btn {
      gap: 5px;
      padding: 7px 8px;
      font-size: 11px;
    }

    .btn--round {
      width: 34px;
      padding: 0;
    }

    .dock__hint {
      padding-inline: 0;
      font-size: 9.5px;
    }

    .dock__meta {
      gap: 5px;
    }
  }

  @media (max-height: 560px) {
    .wish {
      padding-top: calc(10px + env(safe-area-inset-top, 0px));
    }

    .wish__eyebrow {
      display: none;
    }

    .wish__title {
      font-size: clamp(19px, 3.2vw, 30px);
      line-height: 0.98;
    }

    .wish__line {
      display: inline;
    }

    .veil--top {
      height: 40vh;
    }

    .dock {
      bottom: calc(8px + env(safe-area-inset-bottom, 0px));
      flex-direction: row;
      gap: 4px;
      padding: 6px 8px;
      border-radius: 999px;
    }

    .dock__meta {
      flex-wrap: nowrap;
      gap: 0;
      width: auto;
      padding: 0;
    }

    .dock__hint,
    .dock__divider {
      display: none;
    }

    .mode-btn__label {
      display: none;
    }

    .mode-btn {
      min-height: 30px;
      padding: 5px 6px;
    }

    .btn {
      min-height: 34px;
      padding: 6px 10px;
      font-size: 11.5px;
    }

    .btn--round {
      width: 34px;
      padding: 0;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .loader__rays,
    .loader__progress span {
      animation: none;
    }

    .wish,
    .dock,
    .dock__hint,
    .dock__divider,
    .mode-switch,
    .mode-btn,
    .btn,
    .veil,
    .wish__title,
    .wish__title em,
    .wish__eyebrow,
    .wish__rule,
    .wish__spark,
    .loader,
    .sheet,
    .sheet-backdrop {
      transition: none;
      animation: none;
    }
  }
</style>
