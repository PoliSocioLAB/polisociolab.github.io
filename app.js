(() => {
  "use strict";

  const canvas = document.getElementById("chamberCanvas");
  if (!canvas) return;
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) return;

  const motionToggle = document.getElementById("motionToggle");
  const frameTopEl = document.querySelector(".frame-top");
  const frameBottomEl = document.querySelector(".frame-bottom");

  // Datos oficiales verificados:
  // - Población residente: INE, 1 de enero de 2025 (total Andalucía: 8.676.713 hab.)
  // - Escaños: Parlamento de Andalucía, Ley 1/1986 Electoral de Andalucía (total: 109 escaños)
  // Topología geográfica exacta en dos franjas Oeste -> Este:
  // - Franja norte (Guadalquivir / Sierra Morena): Huelva, Sevilla, Córdoba, Jaén
  // - Franja sur (Litoral Atlántico / Mediterráneo): Cádiz, Málaga, Granada, Almería
  const RAW_PROVINCES = [
    { code: "H", name: "Huelva", pop: 538789, seats: 11, row: 0, order: 0 },
    { code: "SE", name: "Sevilla", pop: 1977664, seats: 18, row: 0, order: 1 },
    { code: "CO", name: "Córdoba", pop: 773163, seats: 12, row: 0, order: 2 },
    { code: "J", name: "Jaén", pop: 618143, seats: 11, row: 0, order: 3 },
    { code: "CA", name: "Cádiz", pop: 1261420, seats: 15, row: 1, order: 0 },
    { code: "MA", name: "Málaga", pop: 1791183, seats: 17, row: 1, order: 1 },
    { code: "GR", name: "Granada", pop: 945797, seats: 13, row: 1, order: 2 },
    { code: "AL", name: "Almería", pop: 770554, seats: 12, row: 1, order: 3 },
  ];

  const TOTAL_POP = RAW_PROVINCES.reduce((acc, p) => acc + p.pop, 0); // 8.676.713
  const TOTAL_SEATS = RAW_PROVINCES.reduce((acc, p) => acc + p.seats, 0); // 109
  const AVG_POP_PER_SEAT = Math.round(TOTAL_POP / TOTAL_SEATS); // 79.603

  const LIGHT_COLORS = {
    paper: "#F6F6F4",
    plateBase: "#FFFFFF",
    ink: [20, 22, 25],
    muted: "#575D67",
    line: "#C9CDD4",
    lineStrong: "#181B20",
    gain: [14, 106, 82], // Verde mineral PoliSocioLAB (gana peso relativo en escaños)
    loss: [198, 72, 10], // Naranja Facultad CPS UGR (pierde peso relativo en escaños)
    gainText: "#0B5844",
    lossText: "#B84408",
    meridian: "rgba(20, 22, 25, 0.11)",
    tintBase: 0.085,
    tintHover: 0.075,
    borderRest: 0.32,
    borderReveal: 0.78,
    seatRestAlpha: 0.32,
    seatRevealAlpha: 0.85,
  };

  const DARK_COLORS = {
    paper: "#0F1216",
    plateBase: "#171C23",
    ink: [238, 241, 246],
    muted: "#9BA5B5",
    line: "#2E3745",
    lineStrong: "#EEF1F6",
    gain: [45, 196, 152], // Verde mineral luminoso sobre pizarra oscura
    loss: [247, 140, 70], // Naranja Facultad CPS UGR adaptado a modo oscuro
    gainText: "#5CD6B2",
    lossText: "#F78C46",
    meridian: "rgba(238, 241, 246, 0.12)",
    tintBase: 0.13,
    tintHover: 0.09,
    borderRest: 0.24,
    borderReveal: 0.78,
    seatRestAlpha: 0.38,
    seatRevealAlpha: 0.9,
  };

  const colorSchemeQuery = window.matchMedia("(prefers-color-scheme: dark)");

  function getPalette() {
    const dark = window.poliSocioTheme?.getResolved
      ? window.poliSocioTheme.getResolved() === "dark"
      : colorSchemeQuery.matches;
    return dark ? DARK_COLORS : LIGHT_COLORS;
  }

  let COLORS = getPalette();

  const reducedMotionQuery = window.matchMedia(
    "(prefers-reduced-motion: reduce)"
  );
  let prefersReduced = reducedMotionQuery.matches;
  let isRunning = !prefersReduced;
  let userPaused = false;
  let rafId = 0;
  let lastTime = performance.now();
  let simTime = 0;

  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  // Morph continuo t en [0, 1]: 0 = Población (Sociología), 1 = Parlamento de Andalucía (Ciencia Política)
  let targetMorph = 0;
  let morph = 0;
  let morphVel = 0;
  let hasInteracted = false;

  const layout = {
    cx: 0,
    cy: 0,
    axisLeft: 0,
    axisRight: 0,
    axisY: 0,
    footerY: 0,
    totalArea: 180000,
    gap: 8,
    narrow: false,
  };

  const pointer = {
    x: -9999,
    y: -9999,
    active: false,
    overUi: false,
    hoveredIndex: -1,
    selectedIndex: -1,
  };

  const provinces = RAW_PROVINCES.map((p, index) => {
    const popShare = p.pop / TOTAL_POP;
    const seatShare = p.seats / TOTAL_SEATS;
    const diffPp = (seatShare - popShare) * 100;
    const popPerSeat = Math.round(p.pop / p.seats);
    const distortion = clamp((seatShare - popShare) / 0.0628, -1, 1);

    return {
      ...p,
      index,
      popShare,
      seatShare,
      diffPp,
      popPerSeat,
      distortion,
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      side: 100,
      sideVel: 0,
      tx: 0,
      ty: 0,
      tside: 100,
      popSide: 100,
      hover: 0,
    };
  });

  const NORTH_ROW = provinces.filter((p) => p.row === 0);
  const SOUTH_ROW = provinces.filter((p) => p.row === 1);

  function clamp(v, min, max) {
    return v < min ? min : v > max ? max : v;
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function rgbaStr(rgb, a) {
    return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(3)})`;
  }

  function formatInt(n) {
    return String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  }

  function formatDecimal(n, digits) {
    return n.toFixed(digits).replace(".", ",");
  }

  function formatMillions(pop) {
    if (pop >= 1000000) {
      return `${formatDecimal(pop / 1000000, 2)} M`;
    }
    return `${Math.round(pop / 1000)} mil`;
  }

  // Calcula las dimensiones unitarias (con totalArea = 1) de la caja envolvente para un valor dado de t
  function measureNormalizedEnvelope(t) {
    const northSides = NORTH_ROW.map((p) =>
      Math.sqrt(lerp(p.popShare, p.seatShare, t))
    );
    const southSides = SOUTH_ROW.map((p) =>
      Math.sqrt(lerp(p.popShare, p.seatShare, t))
    );

    const northW = northSides.reduce((a, b) => a + b, 0);
    const southW = southSides.reduce((a, b) => a + b, 0);
    // Desplazamiento geográfico hacia el este de la franja sur (Cádiz nace bajo Huelva/Sevilla, Almería sobresale al este)
    const southShift = northSides[0] * 0.68;

    const totalW = Math.max(northW, southShift + southW);
    const northH = Math.max(...northSides);
    const southH = Math.max(...southSides);
    return { totalW, totalH: northH + southH };
  }

  function computeLayout() {
    const narrow = width < 780;
    layout.narrow = narrow;

    const padX = clamp(width * 0.06, 18, 96);
    const measuredTop = frameTopEl
      ? Math.ceil(frameTopEl.getBoundingClientRect().bottom) + (narrow ? 12 : 10)
      : 0;
    const measuredBottom = frameBottomEl
      ? Math.ceil(height - frameBottomEl.getBoundingClientRect().top) + (narrow ? 16 : 14)
      : 0;
    const topClear = Math.max(92, measuredTop);
    const bottomClear = Math.max(narrow ? 248 : 156, measuredBottom);
    const availW = Math.max(260, width - padX * 2);

    layout.cx = width * 0.5;
    layout.axisY = topClear + (narrow ? 22 : 28);
    layout.footerY = height - bottomClear - (narrow ? 20 : 18);

    const mapTop = layout.axisY + (narrow ? 24 : 32);
    const mapBottom = layout.footerY - (narrow ? 38 : 36);
    const mapH = Math.max(170, mapBottom - mapTop);
    const mapW = Math.min(availW, narrow ? availW : 960);

    layout.cy = (mapTop + mapBottom) * 0.5;
    layout.axisLeft = layout.cx - Math.min(mapW * 0.46, 360);
    layout.axisRight = layout.cx + Math.min(mapW * 0.46, 360);
    layout.gap = narrow ? 5 : 8;

    // Garantizar que las 8 placas caben enteras tanto en t=0 (Población) como en t=1 (Parlamento) sin solaparse
    const env0 = measureNormalizedEnvelope(0);
    const env1 = measureNormalizedEnvelope(1);
    const worstW = Math.max(env0.totalW, env1.totalW);
    const worstH = Math.max(env0.totalH, env1.totalH);

    const usableW = Math.max(180, mapW - layout.gap * 4);
    const usableH = Math.max(140, mapH - layout.gap * 2);
    const scale = Math.min(usableW / worstW, usableH / worstH);

    layout.totalArea = clamp(scale * scale, 24000, 215000);

    for (let i = 0; i < provinces.length; i += 1) {
      provinces[i].popSide = Math.sqrt(provinces[i].popShare * layout.totalArea);
    }
  }

  // Trazado analítico exacto: 0 px de solapamiento garantizado en todo t ∈ [0, 1] y en cualquier pantalla
  function solveCartogramTargets(t, snapImmediately) {
    const gap = layout.gap;

    for (let i = 0; i < provinces.length; i += 1) {
      const p = provinces[i];
      const share = lerp(p.popShare, p.seatShare, t);
      p.tside = Math.sqrt(share * layout.totalArea);
    }

    // Fila norte (Huelva, Sevilla, Córdoba, Jaén) apoyada sobre el eje horizontal común (y = -gap/2)
    let cursorX = 0;
    let northMaxH = 0;
    for (let i = 0; i < NORTH_ROW.length; i += 1) {
      const p = NORTH_ROW[i];
      p.tx = cursorX + p.tside * 0.5;
      p.ty = -gap * 0.5 - p.tside * 0.5;
      cursorX += p.tside + gap;
      if (p.tside > northMaxH) northMaxH = p.tside;
    }
    const northWidth = cursorX - gap;

    // Fila sur (Cádiz, Málaga, Granada, Almería) colgada bajo el mismo eje horizontal (y = +gap/2),
    // desplazada al este siguiendo la silueta geográfica real de Andalucía
    const southShift = NORTH_ROW[0].tside * 0.68;
    cursorX = southShift;
    let southMaxH = 0;
    for (let i = 0; i < SOUTH_ROW.length; i += 1) {
      const p = SOUTH_ROW[i];
      p.tx = cursorX + p.tside * 0.5;
      p.ty = gap * 0.5 + p.tside * 0.5;
      cursorX += p.tside + gap;
      if (p.tside > southMaxH) southMaxH = p.tside;
    }
    const southRight = cursorX - gap;

    // Centrar la envolvente real en (layout.cx, layout.cy)
    const minX = 0;
    const maxX = Math.max(northWidth, southRight);
    const minY = -gap * 0.5 - northMaxH;
    const maxY = gap * 0.5 + southMaxH;

    const offsetX = layout.cx - (minX + maxX) * 0.5;
    const offsetY = layout.cy - (minY + maxY) * 0.5;

    for (let i = 0; i < provinces.length; i += 1) {
      const p = provinces[i];
      p.tx += offsetX;
      p.ty += offsetY;

      if (snapImmediately) {
        p.x = p.tx;
        p.y = p.ty;
        p.side = p.tside;
        p.vx = 0;
        p.vy = 0;
        p.sideVel = 0;
      }
    }
  }

  function hitTestProvince(x, y) {
    for (let i = 0; i < provinces.length; i += 1) {
      const p = provinces[i];
      const half = p.side * 0.5;
      if (
        x >= p.x - half &&
        x <= p.x + half &&
        y >= p.y - half &&
        y <= p.y + half
      ) {
        return i;
      }
    }
    return -1;
  }

  function pointerToMorph(clientX) {
    const span = Math.max(120, layout.axisRight - layout.axisLeft);
    return clamp((clientX - layout.axisLeft) / span, 0, 1);
  }

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    computeLayout();
    solveCartogramTargets(morph, true);
    render();
  }

  function step(dt) {
    const stepScale = clamp(dt * 60, 0.35, 2.0);
    simTime += dt;

    // Antes del primer contacto del usuario, un vaivén sereno muestra la transformación Población <-> Parlamento
    if (!hasInteracted) {
      const wave = 0.5 - 0.5 * Math.cos(simTime * 0.42);
      targetMorph = wave * wave * (3 - 2 * wave);
    }

    morphVel += (targetMorph - morph) * 0.14 * stepScale;
    morphVel *= Math.pow(0.75, stepScale);
    morph = clamp(morph + morphVel * stepScale, 0, 1);

    solveCartogramTargets(morph, false);

    const pActive = pointer.active && !pointer.overUi;
    pointer.hoveredIndex = pActive ? hitTestProvince(pointer.x, pointer.y) : -1;

    for (let i = 0; i < provinces.length; i += 1) {
      const p = provinces[i];
      const highlighted =
        pointer.hoveredIndex === i ||
        (pointer.hoveredIndex === -1 && pointer.selectedIndex === i);
      p.hover = lerp(p.hover, highlighted ? 1 : 0, 0.22 * stepScale);

      p.vx += (p.tx - p.x) * 0.22 * stepScale;
      p.vy += (p.ty - p.y) * 0.22 * stepScale;
      const damp = Math.pow(0.72, stepScale);
      p.vx *= damp;
      p.vy *= damp;
      p.x += p.vx * stepScale;
      p.y += p.vy * stepScale;

      p.sideVel += (p.tside - p.side) * 0.22 * stepScale;
      p.sideVel *= Math.pow(0.72, stepScale);
      p.side = Math.max(24, p.side + p.sideVel * stepScale);
    }
  }

  function drawMorphAxis() {
    ctx.save();

    const y = Math.round(layout.axisY) + 0.5;
    const xL = layout.axisLeft;
    const xR = layout.axisRight;
    const knobX = lerp(xL, xR, morph);

    // Línea vertical muy fina que acompaña el punto activo de lectura
    if (pointer.active && !pointer.overUi) {
      const mx = Math.round(knobX) + 0.5;
      ctx.strokeStyle = COLORS.meridian;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(mx, y + 6);
      ctx.lineTo(mx, layout.footerY - (layout.narrow ? 20 : 12));
      ctx.stroke();
    }

    // Regla horizontal arquitectónica entre Población (0) y Parlamento de Andalucía (1)
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(xL, y);
    ctx.lineTo(xR, y);
    ctx.stroke();

    ctx.strokeStyle = COLORS.lineStrong;
    ctx.beginPath();
    ctx.moveTo(Math.round(xL) + 0.5, y - 4);
    ctx.lineTo(Math.round(xL) + 0.5, y + 4);
    ctx.moveTo(Math.round(xR) + 0.5, y - 4);
    ctx.lineTo(Math.round(xR) + 0.5, y + 4);
    ctx.stroke();

    const ks = 7;
    ctx.fillStyle = morph > 0.5 ? COLORS.lossText : COLORS.lineStrong;
    ctx.fillRect(Math.round(knobX - ks * 0.5), Math.round(y - ks * 0.5), ks, ks);

    const labelSize = layout.narrow ? 11.5 : 13;
    const popActive = 1 - morph;
    const parlActive = morph;

    ctx.textBaseline = "bottom";
    ctx.font = `${popActive > 0.5 ? 700 : 500} ${labelSize}px "Schibsted Grotesk", system-ui, sans-serif`;
    ctx.fillStyle = popActive > 0.5 ? COLORS.lineStrong : COLORS.muted;
    ctx.textAlign = "left";
    ctx.fillText(
      layout.narrow ? "Población (INE)" : "Población (8,68 M hab.)",
      xL,
      y - 9
    );

    ctx.font = `${parlActive > 0.5 ? 700 : 500} ${labelSize}px "Schibsted Grotesk", system-ui, sans-serif`;
    ctx.fillStyle = parlActive > 0.5 ? COLORS.lineStrong : COLORS.muted;
    ctx.textAlign = "right";
    ctx.fillText(
      layout.narrow ? "Parlamento (109)" : "Parlamento de Andalucía (109 escaños)",
      xR,
      y - 9
    );

    ctx.restore();
  }

  function drawSeatUnits(p, x, y, side, accentRgb, accentStrength) {
    const seats = p.seats;
    const cols = seats >= 16 ? 5 : 4;
    const rows = Math.ceil(seats / cols);

    // Tamaño fijo por escaño en toda Andalucía: en Población (t=0) muestra la densidad desigual;
    // en Parlamento (t=1) la densidad de módulos queda exactamente equilibrada en las 8 provincias
    const oneSeatArea = layout.totalArea / TOTAL_SEATS;
    const unitStep = Math.sqrt(oneSeatArea) * (layout.narrow ? 0.28 : 0.34);
    const dotSize = clamp(unitStep * 0.44, 2, 4.4);

    const gridW = (cols - 1) * unitStep + dotSize;
    const gridH = (rows - 1) * unitStep + dotSize;
    const pad = clamp(side * 0.095, 5, 13);

    const startX = x + side * 0.5 - pad - gridW;
    const startY = y + side * 0.5 - pad - gridH;

    if (gridW > side - pad * 2 || gridH > side * 0.52) return;

    const r = Math.round(lerp(COLORS.ink[0], accentRgb[0], accentStrength));
    const g = Math.round(lerp(COLORS.ink[1], accentRgb[1], accentStrength));
    const b = Math.round(lerp(COLORS.ink[2], accentRgb[2], accentStrength));
    const alpha =
      lerp(COLORS.seatRestAlpha, COLORS.seatRevealAlpha, accentStrength) +
      p.hover * 0.15;

    ctx.fillStyle = `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;

    for (let s = 0; s < seats; s += 1) {
      const col = s % cols;
      const row = Math.floor(s / cols);
      ctx.fillRect(startX + col * unitStep, startY + row * unitStep, dotSize, dotSize);
    }
  }

  function drawProvinces() {
    ctx.save();

    const drawOrder = provinces
      .map((_, i) => i)
      .sort((a, b) => provinces[a].hover - provinces[b].hover);

    // 1. Primero dibujar las placas sólidas y sus contenidos
    for (let k = 0; k < drawOrder.length; k += 1) {
      const p = provinces[drawOrder[k]];
      const half = p.side * 0.5;
      const left = p.x - half;
      const top = p.y - half;

      const isGain = p.distortion >= 0;
      const accentRgb = isGain ? COLORS.gain : COLORS.loss;
      const mag = Math.abs(p.distortion);
      const reveal = morph * (0.32 + 0.68 * mag);

      // Placa arquitectónica cuadrada (esquinas rectas, sin sombra)
      ctx.fillStyle = COLORS.plateBase;
      ctx.fillRect(left, top, p.side, p.side);

      if (reveal > 0.01) {
        const tintAlpha = reveal * (COLORS.tintBase + p.hover * COLORS.tintHover);
        ctx.fillStyle = rgbaStr(accentRgb, tintAlpha);
        ctx.fillRect(left, top, p.side, p.side);
      }

      const borderR = Math.round(lerp(COLORS.ink[0], accentRgb[0], reveal));
      const borderG = Math.round(lerp(COLORS.ink[1], accentRgb[1], reveal));
      const borderB = Math.round(lerp(COLORS.ink[2], accentRgb[2], reveal));
      const borderAlpha =
        p.hover > 0.1 ? 0.95 : lerp(COLORS.borderRest, COLORS.borderReveal, reveal);

      ctx.strokeStyle = `rgba(${borderR}, ${borderG}, ${borderB}, ${borderAlpha.toFixed(3)})`;
      ctx.lineWidth = p.hover > 0.1 ? 1.75 : 1;
      ctx.strokeRect(
        Math.round(left) + 0.5,
        Math.round(top) + 0.5,
        Math.round(p.side),
        Math.round(p.side)
      );

      drawSeatUnits(p, p.x, p.y, p.side, accentRgb, reveal);

      // Tipografía editorial en esquina superior izquierda
      const pad = clamp(p.side * 0.095, 5, 13);
      const showFullName = p.side >= (layout.narrow ? 68 : 88);
      const titleSize = clamp(p.side * 0.115, 10, 16);
      const valSize = clamp(p.side * 0.092, 9, 12.5);

      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.font = `700 ${titleSize.toFixed(1)}px "Schibsted Grotesk", system-ui, sans-serif`;
      ctx.fillStyle = COLORS.lineStrong;
      ctx.fillText(showFullName ? p.name : p.code, left + pad, top + pad);

      const sharePct = lerp(p.popShare * 100, p.seatShare * 100, morph);
      let metricLabel;
      if (morph <= 0.18) {
        metricLabel =
          p.side >= 108
            ? `${formatMillions(p.pop)} (${formatDecimal(p.popShare * 100, 1)}%)`
            : `${formatDecimal(p.popShare * 100, 1)}%`;
      } else if (morph >= 0.82) {
        metricLabel =
          p.side >= 108
            ? `${p.seats} esc. (${formatDecimal(p.seatShare * 100, 1)}%)`
            : `${p.seats} esc.`;
      } else {
        metricLabel = `${formatDecimal(sharePct, 1)}%`;
      }

      ctx.font = `500 ${valSize.toFixed(1)}px "Schibsted Grotesk", system-ui, sans-serif`;
      ctx.fillStyle =
        reveal > 0.35 ? (isGain ? COLORS.gainText : COLORS.lossText) : COLORS.muted;
      ctx.fillText(metricLabel, left + pad, top + pad + titleSize * 1.28);

      if (morph >= 0.78 && p.side >= 114) {
        const sign = p.diffPp >= 0 ? "+" : "−";
        const deltaStr = `${sign}${formatDecimal(Math.abs(p.diffPp), 1)} pp`;
        ctx.font = `600 ${(valSize * 0.92).toFixed(1)}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.globalAlpha = clamp((morph - 0.78) / 0.18, 0, 1);
        ctx.fillText(
          deltaStr,
          left + pad,
          top + pad + titleSize * 1.28 + valSize * 1.32
        );
        ctx.globalAlpha = 1;
      }
    }

    // 2. Contorno fantasma del tamaño demográfico (t=0) solo para la provincia en foco
    //    (o Sevilla y Huelva en t > 0.85 si no hay foco, para evidenciar los dos extremos sin ruido)
    if (morph > 0.18) {
      for (let i = 0; i < provinces.length; i += 1) {
        const p = provinces[i];
        const showGhost =
          p.hover > 0.12 ||
          (pointer.hoveredIndex === -1 &&
            pointer.selectedIndex === -1 &&
            morph > 0.82 &&
            (p.code === "SE" || p.code === "H"));
        if (!showGhost) continue;

        const gHalf = p.popSide * 0.5;
        const gAlpha = morph * (p.hover > 0.12 ? 0.46 : 0.22);
        ctx.strokeStyle = rgbaStr(COLORS.ink, gAlpha);
        ctx.lineWidth = 1;
        ctx.setLineDash([3, 3]);
        ctx.strokeRect(
          Math.round(p.x - gHalf) + 0.5,
          Math.round(p.y - gHalf) + 0.5,
          Math.round(p.popSide),
          Math.round(p.popSide)
        );
        ctx.setLineDash([]);
      }
    }

    ctx.restore();
  }

  function drawReadoutLine() {
    ctx.save();

    const y = layout.footerY;
    const size = layout.narrow ? 11.5 : 13;
    const activeIdx =
      pointer.hoveredIndex >= 0 ? pointer.hoveredIndex : pointer.selectedIndex;

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    if (activeIdx >= 0) {
      const p = provinces[activeIdx];
      const sign = p.diffPp >= 0 ? "+" : "−";

      if (layout.narrow) {
        ctx.font = `700 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.fillStyle = COLORS.lineStrong;
        ctx.fillText(
          `${p.name}: ${formatInt(p.pop)} hab. (${formatDecimal(p.popShare * 100, 1)}%)`,
          layout.cx,
          y - 8
        );
        ctx.font = `500 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.fillStyle = p.distortion >= 0 ? COLORS.gainText : COLORS.lossText;
        ctx.fillText(
          `${p.seats} escaños (${formatDecimal(p.seatShare * 100, 1)}%, ${sign}${formatDecimal(Math.abs(p.diffPp), 1)} pp)`,
          layout.cx,
          y + 9
        );
      } else {
        const line = `${p.name}    ${formatInt(p.pop)} hab. (${formatDecimal(p.popShare * 100, 1)}%)    ${p.seats} escaños (${formatDecimal(p.seatShare * 100, 1)}%, ${sign}${formatDecimal(Math.abs(p.diffPp), 1)} pp)    ${formatInt(p.popPerSeat)} hab./escaño`;
        ctx.font = `600 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.fillStyle = COLORS.lineStrong;
        ctx.fillText(line, layout.cx, y);
      }
    } else if (layout.narrow) {
      if (morph < 0.5) {
        ctx.font = `600 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.fillStyle = COLORS.lineStrong;
        ctx.fillText(
          `Andalucía: ${formatInt(TOTAL_POP)} hab. (INE 2025)`,
          layout.cx,
          y - 8
        );
        ctx.font = `500 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.fillStyle = COLORS.muted;
        ctx.fillText(
          `Media: ${formatInt(AVG_POP_PER_SEAT)} hab./escaño`,
          layout.cx,
          y + 9
        );
      } else {
        ctx.font = `600 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.fillStyle = COLORS.lineStrong;
        ctx.fillText(
          `Parlamento de Andalucía: ${TOTAL_SEATS} escaños`,
          layout.cx,
          y - 8
        );
        ctx.font = `500 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
        ctx.fillStyle = COLORS.muted;
        ctx.fillText(
          "Huelva 48.981 frente a Sevilla 109.870 hab./esc.",
          layout.cx,
          y + 9
        );
      }
    } else {
      const summary =
        morph < 0.5
          ? `Andalucía    ${formatInt(TOTAL_POP)} habitantes (INE 2025)    Media: ${formatInt(AVG_POP_PER_SEAT)} hab./escaño`
          : `Parlamento de Andalucía    ${TOTAL_SEATS} escaños    De 48.981 hab./escaño (Huelva) a 109.870 (Sevilla)`;
      ctx.font = `500 ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(summary, layout.cx, y);
    }

    ctx.restore();
  }

  function render() {
    ctx.fillStyle = COLORS.paper;
    ctx.fillRect(0, 0, width, height);

    drawMorphAxis();
    drawProvinces();
    drawReadoutLine();
  }

  function loop(now) {
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    step(dt);
    render();

    if (isRunning) {
      rafId = window.requestAnimationFrame(loop);
    }
  }

  function syncToggleLabel() {
    if (!motionToggle) return;
    motionToggle.textContent = isRunning
      ? "Pausar"
      : prefersReduced && !userPaused
        ? "Activar animación"
        : "Reanudar";
  }

  function start() {
    if (isRunning) return;
    isRunning = true;
    lastTime = performance.now();
    syncToggleLabel();
    rafId = window.requestAnimationFrame(loop);
  }

  function stop() {
    isRunning = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    syncToggleLabel();
  }

  function toggleEndpoints() {
    hasInteracted = true;
    const next = morph <= 0.5 ? 1 : 0;
    targetMorph = next;

    if (!isRunning) {
      morph = next;
      solveCartogramTargets(morph, true);
      render();
    }
  }

  function isUiTarget(target) {
    if (!(target instanceof Element)) return false;
    return Boolean(target.closest("a, button"));
  }

  window.addEventListener("pointermove", (e) => {
    const overUi = isUiTarget(e.target);
    pointer.overUi = overUi;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;

    if (!overUi && e.pointerType === "mouse") {
      hasInteracted = true;
      pointer.selectedIndex = -1;
      targetMorph = pointerToMorph(e.clientX);
      if (!isRunning) {
        morph = targetMorph;
        solveCartogramTargets(morph, true);
        render();
      }
    }
  });

  window.addEventListener("pointerdown", (e) => {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    if (isUiTarget(e.target)) return;
    pointer.overUi = false;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;

    const hit = hitTestProvince(e.clientX, e.clientY);
    if (e.pointerType !== "mouse" && hit >= 0) {
      pointer.selectedIndex = pointer.selectedIndex === hit ? -1 : hit;
    } else {
      pointer.selectedIndex = -1;
    }
    toggleEndpoints();
  });

  document.addEventListener("pointerleave", () => {
    pointer.active = false;
    pointer.hoveredIndex = -1;
  });

  if (motionToggle) {
    motionToggle.addEventListener("click", () => {
      if (isRunning) {
        userPaused = true;
        stop();
      } else {
        userPaused = false;
        start();
      }
    });
  }

  window.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const tag = document.activeElement ? document.activeElement.tagName : "";
    if (tag === "BUTTON" || tag === "A") return;

    if (e.key === " ") {
      e.preventDefault();
      toggleEndpoints();
    } else if (e.key === "ArrowRight") {
      hasInteracted = true;
      targetMorph = 1;
      if (!isRunning) {
        morph = 1;
        solveCartogramTargets(morph, true);
        render();
      }
    } else if (e.key === "ArrowLeft") {
      hasInteracted = true;
      targetMorph = 0;
      if (!isRunning) {
        morph = 0;
        solveCartogramTargets(morph, true);
        render();
      }
    }
  });

  reducedMotionQuery.addEventListener("change", (e) => {
    prefersReduced = e.matches;
    if (prefersReduced) {
      stop();
      render();
    } else if (!userPaused) {
      start();
    }
  });

  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
    } else if (isRunning && !rafId) {
      lastTime = performance.now();
      rafId = window.requestAnimationFrame(loop);
    }
  });

  window.addEventListener("polisociolab:themechange", () => {
    COLORS = getPalette();
    render();
  });

  if (colorSchemeQuery.addEventListener) {
    colorSchemeQuery.addEventListener("change", () => {
      COLORS = getPalette();
      render();
    });
  }

  window.addEventListener("resize", resize);

  resize();
  syncToggleLabel();

  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => {
      computeLayout();
      solveCartogramTargets(morph, true);
      render();
    });
  }

  if (isRunning) {
    lastTime = performance.now();
    rafId = window.requestAnimationFrame(loop);
  }
})();
