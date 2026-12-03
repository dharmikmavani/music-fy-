import React, { useEffect, useLayoutEffect, useRef, useState, useCallback, type CSSProperties, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { VolumeHighIcon, VolumeLowIcon } from '@hugeicons/core-free-icons';
import './ElasticSlider.css';

const ROOT = 'elastic-slider';
const VALUE = 'elastic-slider__value';
const BODY = 'elastic-slider__body';
const ICON = 'elastic-slider__icon';
const ICON_INNER = 'elastic-slider__icon-inner';
const HIT = 'elastic-slider__hit';
const TRACK = 'elastic-slider__track';
const RANGE = 'elastic-slider__range';
const CONTENT = 'elastic-slider__content';
const FILL_CONTENT = 'elastic-slider__content elastic-slider__content--fill';
const TICK = 'elastic-slider__tick';
const FILL_TICK = 'elastic-slider__tick elastic-slider__tick--fill';
const THUMB = 'elastic-slider__thumb';
const BUBBLE = 'elastic-slider__bubble';
const BUBBLE_TEXT = 'elastic-slider__bubble-text';

const TAU = Math.PI * 2;
const VALUE_POSITIONS = ['top', 'bubble', 'inside', 'none'];
const DARK_INK = 'rgba(18, 15, 23, 0.86)';
const LIGHT_INK = 'rgba(255, 255, 255, 0.94)';

const useIsoLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const decimalsOf = (step: number) => {
  const text = String(step);
  return text.includes('.') ? text.split('.')[1].length : 0;
};

const rubber = (distance: number, limit: number) =>
  limit > 0 ? 2 * (1 / (1 + Math.exp(-distance / limit)) - 0.5) * limit : 0;

const prefersReduced = () =>
  typeof window !== 'undefined' && (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false);

const colorCache = new Map<string, [number, number, number, number]>();

const parseColor = (text: string): [number, number, number, number] | null => {
  if (!text) return null;
  const cached = colorCache.get(text);
  if (cached) return cached;

  if (text.startsWith('#')) {
    let hex = text.slice(1).trim();
    if (hex.length === 3) {
      hex = hex.split('').map(c => c + c).join('');
    }
    if (hex.length === 6) {
      const num = parseInt(hex, 16);
      const res: [number, number, number, number] = [(num >> 16) & 255, (num >> 8) & 255, num & 255, 1];
      colorCache.set(text, res);
      return res;
    }
  }

  const match = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/i.exec(text.trim());
  if (match) {
    const res: [number, number, number, number] = [
      Number(match[1]),
      Number(match[2]),
      Number(match[3]),
      match[4] === undefined ? 1 : Number(match[4])
    ];
    colorCache.set(text, res);
    return res;
  }

  return null;
};

export interface ElasticSliderProps {
  value?: number;
  defaultValue?: number;
  startingValue?: number;
  maxValue?: number;
  isStepped?: boolean;
  stepSize?: number;
  onChange?: (value: number) => void;
  onChangeEnd?: (value: number) => void;
  orientation?: 'horizontal' | 'vertical';
  leftIcon?: ReactNode;
  rightIcon?: ReactNode;
  iconPlacement?: 'outside' | 'inside';
  valuePosition?: 'top' | 'bubble' | 'inside' | 'none';
  formatValue?: (value: number) => string;
  ticks?: boolean | number[];
  thumb?: boolean;
  fillFrom?: number;
  thickness?: number;
  activeThickness?: number;
  radius?: number;
  restOpacity?: number;
  growOnHover?: boolean;
  maxStretch?: number;
  bounce?: number;
  jumpToClick?: boolean;
  wheel?: boolean;
  trackColor?: string;
  rangeColor?: string;
  iconColor?: string;
  contentColor?: string;
  fillContentColor?: string;
  thumbColor?: string;
  disabled?: boolean;
  ariaLabel?: string;
  className?: string;
  style?: CSSProperties;
}

export function ElasticSlider({
  value,
  defaultValue = 50,
  startingValue = 0,
  maxValue = 100,
  isStepped = false,
  stepSize = 1,
  onChange,
  onChangeEnd,
  orientation = 'horizontal',
  leftIcon = <HugeiconsIcon icon={VolumeLowIcon} size={20} strokeWidth={1.75} />,
  rightIcon = <HugeiconsIcon icon={VolumeHighIcon} size={20} strokeWidth={1.75} />,
  iconPlacement = 'outside',
  valuePosition = 'bubble',
  formatValue,
  ticks = false,
  thumb = true,
  fillFrom,
  thickness = 6,
  activeThickness = 12,
  radius,
  restOpacity = 0.85,
  growOnHover = true,
  maxStretch = 45,
  bounce = 0.5,
  jumpToClick = true,
  wheel = false,
  trackColor = 'rgba(255, 255, 255, 0.25)',
  rangeColor = '#ffffff',
  iconColor = 'currentColor',
  contentColor = 'currentColor',
  fillContentColor = 'auto',
  thumbColor = '#ffffff',
  disabled = false,
  ariaLabel = 'Slider',
  className = '',
  style
}: ElasticSliderProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const hitRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const rangeRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLSpanElement>(null);
  const bubbleRef = useRef<HTMLSpanElement>(null);
  const startIconRef = useRef<HTMLSpanElement>(null);
  const endIconRef = useRef<HTMLSpanElement>(null);
  const bubbleTimerRef = useRef<any>(null);

  const lo = Math.min(startingValue, maxValue);
  const hi = Math.max(startingValue, maxValue);
  const span = hi - lo || 1;
  const step = isStepped && stepSize > 0 ? stepSize : 0;
  const vertical = orientation === 'vertical';
  const controlled = value !== undefined;
  const [inner, setInner] = useState(defaultValue);
  const current = clamp(controlled ? (value as number) : inner, lo, hi);
  const currentRef = useRef(current);

  const motion = useRef({
    p: (current - lo) / span,
    vp: 0,
    target: (current - lo) / span,
    s: 0,
    vs: 0,
    side: 1,
    held: false,
    a: 0,
    va: 0,
    goal: 0,
    length: 100,
    dragging: false,
    hovered: false,
    focused: false,
    showBubble: false,
    raf: 0,
    last: 0,
    ready: false
  });
  const drag = useRef<{ id: number; origin: number; from: number | null } | null>(null);

  const settings = {
    lo,
    hi,
    span,
    step,
    vertical,
    origin: clamp(((fillFrom ?? lo) - lo) / span, 0, 1),
    thickness: Math.max(1, thickness),
    activeThickness: Math.max(1, activeThickness),
    radius,
    restOpacity: clamp(restOpacity, 0, 1),
    growOnHover,
    maxStretch: Math.max(0, maxStretch),
    bounce: clamp(bounce, 0, 0.95),
    jumpToClick,
    controlled,
    onChange,
    onChangeEnd,
    formatValue
  };
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const snap = (raw: number) => {
    const s = settingsRef.current;
    let next = clamp(raw, s.lo, s.hi);
    if (s.step) next = clamp(s.lo + Math.round((next - s.lo) / s.step) * s.step, s.lo, s.hi);
    return Number(next.toFixed(10));
  };

  const triggerBubble = useCallback(() => {
    const m = motion.current;
    m.showBubble = true;
    if (bubbleRef.current) {
      bubbleRef.current.style.opacity = '1';
    }
    clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = setTimeout(() => {
      m.showBubble = false;
      if (bubbleRef.current && !m.dragging && !m.hovered) {
        bubbleRef.current.style.opacity = '0';
      }
    }, 1200);
  }, []);

  const paint = useCallback(() => {
    const m = motion.current;
    const s = settingsRef.current;
    const track = trackRef.current;
    const range = rangeRef.current;
    if (!track || !range) return;

    const thick = s.thickness + (s.activeThickness - s.thickness) * m.a;
    track.style.width = s.vertical ? `${thick.toFixed(2)}px` : '';
    track.style.height = s.vertical ? '' : `${thick.toFixed(2)}px`;
    track.style.setProperty('--elastic-slider-reveal', clamp((thick - 14) / 10, 0, 1).toFixed(3));

    const length = Math.max(1, m.length);
    const alongVal = 1 + m.s / length;
    const acrossVal = 1 - 0.22 * clamp(m.s / Math.max(1, s.maxStretch), -1, 1);
    const atEnd = m.side > 0;
    track.style.transformOrigin = s.vertical ? (atEnd ? '50% 100%' : '50% 0%') : atEnd ? '0% 50%' : '100% 50%';
    const scaleX = s.vertical ? acrossVal : alongVal;
    const scaleY = s.vertical ? alongVal : acrossVal;
    track.style.transform = `scale(${scaleX.toFixed(4)}, ${scaleY.toFixed(4)})`;

    const p = clamp(m.p, 0, 1);
    const from = (Math.min(s.origin, p) * 100).toFixed(3);
    const to = ((1 - Math.max(s.origin, p)) * 100).toFixed(3);
    const round = (s.radius ?? thick / 2).toFixed(2);
    range.style.clipPath = s.vertical
      ? `inset(${to}% 0 ${from}% 0 round ${round}px)`
      : `inset(0 ${to}% 0 ${from}% round ${round}px)`;

    const position = atEnd ? p * length * alongVal : length - (1 - p) * length * alongVal;
    const shift = s.vertical
      ? `translate3d(0, ${(-position).toFixed(2)}px, 0)`
      : `translate3d(${position.toFixed(2)}px, 0, 0)`;

    // Lock thumb exactly centered on the track
    if (thumbRef.current) {
      thumbRef.current.style.transform = `${shift} translate(-50%, -50%) scale(${(1 + 0.12 * m.a).toFixed(3)})`;
    }

    // Lock bubble directly above the thumb
    if (bubbleRef.current) {
      const bubblePad = 18;
      const clampedPos = clamp(position, bubblePad, Math.max(bubblePad, length - bubblePad));
      const bubbleShift = s.vertical
        ? `translate3d(0, ${(-clampedPos).toFixed(2)}px, 0)`
        : `translate3d(${clampedPos.toFixed(2)}px, 0, 0)`;

      const center = s.vertical ? 'translate(0, 50%)' : 'translate(-50%, 0)';
      bubbleRef.current.style.transform = `${bubbleShift} ${center} scale(${(0.85 + 0.15 * m.a).toFixed(3)})`;
      bubbleRef.current.style.opacity = (m.dragging || m.showBubble) ? '1' : '0';

      const bubbleText = bubbleRef.current.firstElementChild as HTMLElement | null;
      if (bubbleText) {
        bubbleText.textContent = s.formatValue ? s.formatValue(currentRef.current) : `${Math.round(currentRef.current)}%`;
      }
    }

    const startShift = atEnd ? 0 : m.s;
    const endShift = atEnd ? m.s : 0;
    const iconScale = (1 + 0.08 * m.a).toFixed(3);
    if (startIconRef.current) {
      startIconRef.current.style.transform = s.vertical
        ? `translate3d(0, ${startShift.toFixed(2)}px, 0) scale(${iconScale})`
        : `translate3d(${(-startShift).toFixed(2)}px, 0, 0) scale(${iconScale})`;
    }
    if (endIconRef.current) {
      endIconRef.current.style.transform = s.vertical
        ? `translate3d(0, ${(-endShift).toFixed(2)}px, 0) scale(${iconScale})`
        : `translate3d(${endShift.toFixed(2)}px, 0, 0) scale(${iconScale})`;
    }
    if (bodyRef.current) {
      bodyRef.current.style.opacity = s.restOpacity < 1 ? (s.restOpacity + (1 - s.restOpacity) * m.a).toFixed(3) : '1';
    }
  }, []);

  const frame = useCallback((now: number) => {
    const m = motion.current;
    m.raf = 0;
    const s = settingsRef.current;
    const elapsed = clamp((now - m.last) / 1000, 0, 1 / 20);
    m.last = now;

    if (prefersReduced()) {
      m.p = m.target;
      m.vp = 0;
      if (!m.held) {
        m.s = 0;
        m.vs = 0;
      }
      m.a = m.goal;
      m.va = 0;
    } else {
      if (m.dragging && !m.held) {
        m.p = m.target;
        m.vp = 0;
      } else {
        const steps = Math.max(1, Math.ceil(elapsed / (1 / 240)));
        const dt = elapsed / steps;
        const fillOmega = TAU / 0.12;
        const fillZeta = 0.92;
        for (let i = 0; i < steps; i++) {
          m.vp += (-fillOmega * fillOmega * (m.p - m.target) - 2 * fillZeta * fillOmega * m.vp) * dt;
          m.p += m.vp * dt;
        }
      }

      const steps = Math.max(1, Math.ceil(elapsed / (1 / 240)));
      const dt = elapsed / steps;
      const stretchOmega = TAU / 0.38;
      const stretchZeta = 1 - 0.9 * s.bounce;
      const activeOmega = TAU / 0.22;
      for (let i = 0; i < steps; i++) {
        if (!m.held) {
          m.vs += (-stretchOmega * stretchOmega * m.s - 2 * stretchZeta * stretchOmega * m.vs) * dt;
          m.s += m.vs * dt;
        }
        m.va += (-activeOmega * activeOmega * (m.a - m.goal) - 2 * 0.9 * activeOmega * m.va) * dt;
        m.a += m.va * dt;
      }
    }

    const settled =
      Math.abs(m.p - m.target) < 0.0004 &&
      Math.abs(m.vp) < 0.002 &&
      (m.held || (Math.abs(m.s) < 0.05 && Math.abs(m.vs) < 0.5)) &&
      Math.abs(m.a - m.goal) < 0.002 &&
      Math.abs(m.va) < 0.005;

    if (settled) {
      m.p = m.target;
      m.vp = 0;
      m.a = m.goal;
      m.va = 0;
      if (!m.held) {
        m.s = 0;
        m.vs = 0;
      }
    }

    paint();
    if (!settled || m.dragging) {
      m.raf = requestAnimationFrame(frame);
    }
  }, [paint]);

  const kick = useCallback(() => {
    const m = motion.current;
    if (m.raf || typeof window === 'undefined') return;
    m.last = performance.now();
    m.raf = requestAnimationFrame(frame);
  }, [frame]);

  const autoInk = useCallback(() => {
    const root = rootRef.current;
    if (!root || fillContentColor !== 'auto') return;
    const color = parseColor(rangeColor);
    const ink =
      !color || color[3] < 0.5
        ? 'var(--elastic-slider-content)'
        : (0.2126 * color[0] + 0.7152 * color[1] + 0.0722 * color[2]) / 255 > 0.55
          ? DARK_INK
          : LIGHT_INK;
    root.style.setProperty('--elastic-slider-fill-content', ink);
  }, [fillContentColor, rangeColor]);

  const refreshGoal = useCallback(() => {
    const m = motion.current;
    m.goal = (m.hovered && settingsRef.current.growOnHover) || m.dragging || m.focused ? 1 : 0;
    kick();
  }, [kick]);

  const pulse = (side: number) => {
    const icon = (side > 0 ? endIconRef : startIconRef).current?.firstElementChild;
    if (!icon || prefersReduced()) return;
    icon.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.35)' }, { transform: 'scale(1)' }], {
      duration: 280,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)'
    });
  };

  const commit = useCallback((next: number) => {
    const s = settingsRef.current;
    const targetFrac = clamp((next - s.lo) / s.span, 0, 1);
    motion.current.target = targetFrac;
    if (motion.current.dragging && !motion.current.held) {
      motion.current.p = targetFrac;
      motion.current.vp = 0;
    }
    paint();
    kick();
    if (next === currentRef.current) return;
    currentRef.current = next;
    if (!s.controlled) setInner(next);
    s.onChange?.(next);
  }, [kick, paint]);

  // When value prop updates (e.g. from +/- buttons or store)
  useIsoLayoutEffect(() => {
    const m = motion.current;
    const prev = currentRef.current;
    currentRef.current = current;
    const fraction = clamp((current - lo) / span, 0, 1);

    m.target = fraction;
    if (!m.dragging) {
      m.p = fraction;
    }

    if (prev !== current && m.ready) {
      triggerBubble();
    }

    if (!m.ready) {
      m.ready = true;
      m.p = fraction;
    }
    paint();
    kick();
  }, [current, lo, span, kick, paint, triggerBubble]);

  useIsoLayoutEffect(() => {
    const hit = hitRef.current;
    if (!hit) return undefined;
    const measure = () => {
      const rect = hit.getBoundingClientRect();
      const measured = settingsRef.current.vertical
        ? (rect.height || hit.clientHeight)
        : (rect.width || hit.clientWidth || hit.parentElement?.clientWidth || 220);
      if (measured > 0) {
        motion.current.length = measured;
        paint();
      }
    };
    measure();
    const t = setTimeout(measure, 60);
    if (typeof ResizeObserver === 'undefined') return () => clearTimeout(t);
    const observer = new ResizeObserver(measure);
    observer.observe(hit);
    return () => {
      clearTimeout(t);
      observer.disconnect();
    };
  }, [vertical, paint]);

  useIsoLayoutEffect(() => {
    autoInk();
    paint();
  }, [autoInk, paint]);

  useEffect(() => {
    refreshGoal();
  }, [growOnHover, refreshGoal]);

  const along = (clientX: number, clientY: number) => {
    const rect = hitRef.current?.getBoundingClientRect();
    if (!rect) return { pos: 0, length: motion.current.length || 1 };
    const length = settingsRef.current.vertical ? (rect.height || 1) : (rect.width || 1);
    const pos = settingsRef.current.vertical ? rect.bottom - clientY : clientX - rect.left;
    return { pos, length };
  };

  const follow = useCallback((clientX: number, clientY: number) => {
    const d = drag.current;
    if (!d) return;
    const m = motion.current;
    const s = settingsRef.current;
    const { pos, length } = along(clientX, clientY);
    m.length = length;
    const fraction = d.from === null ? pos / length : d.from + (pos - d.origin) / length;
    const over = fraction < 0 ? -fraction * length : fraction > 1 ? (fraction - 1) * length : 0;
    if (over > 0 && s.maxStretch > 0) {
      const side = fraction < 0 ? -1 : 1;
      if (!m.held || m.side !== side) pulse(side);
      m.held = true;
      m.side = side;
      m.s = rubber(over, s.maxStretch);
      m.vs = 0;
    } else if (m.held) {
      m.held = false;
    }
    const nextVal = snap(s.lo + clamp(fraction, 0, 1) * s.span);
    commit(nextVal);
  }, [commit]);

  const release = useCallback(() => {
    if (!drag.current) return;
    const m = motion.current;
    drag.current = null;
    m.dragging = false;
    m.held = false;
    hitRef.current?.removeAttribute('data-dragging');
    refreshGoal();
    triggerBubble();
    settingsRef.current.onChangeEnd?.(currentRef.current);
  }, [refreshGoal, triggerBubble]);

  // Pointer Event Handlers (Mouse & Stylus)
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    const hit = hitRef.current;
    if (disabled || !hit) return;
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    event.stopPropagation();
    try {
      hit.setPointerCapture(event.pointerId);
    } catch {}
    const m = motion.current;
    const s = settingsRef.current;
    const { pos, length } = along(event.clientX, event.clientY);
    m.length = length;
    drag.current = {
      id: event.pointerId,
      origin: pos,
      from: s.jumpToClick ? null : m.target
    };
    m.dragging = true;
    hit.setAttribute('data-dragging', '');
    refreshGoal();
    if (bubbleRef.current) bubbleRef.current.style.opacity = '1';
    if (s.jumpToClick) {
      const nextVal = snap(s.lo + clamp(pos / Math.max(1, length), 0, 1) * s.span);
      commit(nextVal);
    }
  };

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!drag.current || drag.current.id !== event.pointerId) return;
    event.stopPropagation();
    follow(event.clientX, event.clientY);
  };

  // Direct Mobile Touch Handlers (Guaranteed 100% Reliable Touchscreen Dragging)
  const onTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    const hit = hitRef.current;
    if (disabled || !hit || event.touches.length === 0) return;
    event.stopPropagation();
    const touch = event.touches[0];
    const m = motion.current;
    const s = settingsRef.current;
    const { pos, length } = along(touch.clientX, touch.clientY);
    m.length = length;
    drag.current = {
      id: 999999,
      origin: pos,
      from: s.jumpToClick ? null : m.target
    };
    m.dragging = true;
    hit.setAttribute('data-dragging', '');
    refreshGoal();
    if (bubbleRef.current) bubbleRef.current.style.opacity = '1';
    if (s.jumpToClick) {
      const nextVal = snap(s.lo + clamp(pos / Math.max(1, length), 0, 1) * s.span);
      commit(nextVal);
    }
  };

  const onTouchMove = (event: React.TouchEvent<HTMLDivElement>) => {
    if (!drag.current || event.touches.length === 0) return;
    event.stopPropagation();
    const touch = event.touches[0];
    follow(touch.clientX, touch.clientY);
  };

  const onTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    event.stopPropagation();
    release();
  };

  // Global window listeners for drag safety
  useEffect(() => {
    const handleGlobalPointerMove = (e: PointerEvent) => {
      if (drag.current && drag.current.id === e.pointerId) {
        follow(e.clientX, e.clientY);
      }
    };
    const handleGlobalPointerUp = (e: PointerEvent) => {
      if (drag.current && drag.current.id === e.pointerId) {
        release();
      }
    };
    window.addEventListener('pointermove', handleGlobalPointerMove, { passive: true });
    window.addEventListener('pointerup', handleGlobalPointerUp);
    window.addEventListener('pointercancel', handleGlobalPointerUp);
    return () => {
      window.removeEventListener('pointermove', handleGlobalPointerMove);
      window.removeEventListener('pointerup', handleGlobalPointerUp);
      window.removeEventListener('pointercancel', handleGlobalPointerUp);
    };
  }, [follow, release]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled) return;
    const s = settingsRef.current;
    const unit = s.step || s.span / 100;
    const large = Math.max(unit, s.span / 10);
    const now = currentRef.current;
    const keys: Record<string, number> = {
      ArrowRight: now + unit,
      ArrowUp: now + unit,
      ArrowLeft: now - unit,
      ArrowDown: now - unit,
      PageUp: now + large,
      PageDown: now - large,
      Home: s.lo,
      End: s.hi
    };
    if (!(event.key in keys)) return;
    event.preventDefault();
    const wanted = keys[event.key];
    const next = snap(wanted);
    commit(next);
    triggerBubble();
    s.onChangeEnd?.(next);
  };

  const label = formatValue
    ? formatValue(current)
    : step
      ? current.toFixed(decimalsOf(step))
      : String(Math.round(current));
  const place = VALUE_POSITIONS.includes(valuePosition) ? valuePosition : 'bubble';
  const inside = iconPlacement === 'inside';
  const insideStart = inside ? leftIcon : null;
  const insideEnd = place === 'inside' ? <span>{label}</span> : inside ? rightIcon : null;
  const count = step ? Math.round((hi - lo) / step) : 0;
  const tickValues = Array.isArray(ticks)
    ? ticks
    : ticks
      ? count > 0 && count <= 40
        ? Array.from({ length: count + 1 }, (_, index) => lo + index * step)
        : Array.from({ length: 11 }, (_, index) => lo + (index / 10) * (hi - lo))
      : [];
  const marks = tickValues.map(tick => (tick - lo) / span).filter(fraction => fraction > 0.001 && fraction < 0.999);
  const marksFor = (name: string) =>
    marks.map(fraction => (
      <span
        key={fraction}
        className={name}
        style={vertical ? { bottom: `${fraction * 100}%` } : { left: `${fraction * 100}%` }}
      />
    ));
  const contentFor = (name: string) =>
    insideStart || insideEnd ? (
      <span className={name}>
        <span>{insideStart}</span>
        <span>{insideEnd}</span>
      </span>
    ) : null;
  const thumbSize = clamp(activeThickness + 6, 16, 26);

  return (
    <div
      ref={rootRef}
      className={[ROOT, className].filter(Boolean).join(' ')}
      style={{
        '--elastic-slider-track': trackColor,
        '--elastic-slider-range': rangeColor,
        '--elastic-slider-icon': iconColor,
        '--elastic-slider-content': contentColor,
        ...(fillContentColor !== 'auto' ? { '--elastic-slider-fill-content': fillContentColor } : {}),
        '--elastic-slider-thumb': thumbColor,
        '--elastic-slider-thumb-size': `${thumbSize}px`,
        '--elastic-slider-hit': `${Math.max(34, thickness, activeThickness)}px`,
        '--elastic-slider-pad': `${Math.max(8, Math.round(thickness * 0.32))}px`,
        ...(radius !== undefined ? { '--elastic-slider-radius': `${radius}px` } : {}),
        ...style
      } as CSSProperties}
      data-orientation={vertical ? 'vertical' : 'horizontal'}
      data-disabled={disabled ? '' : undefined}
      onPointerEnter={() => {
        motion.current.hovered = true;
        autoInk();
        refreshGoal();
      }}
      onPointerLeave={() => {
        motion.current.hovered = false;
        refreshGoal();
      }}
    >
      {place === 'top' && (
        <span className={VALUE} aria-hidden="true">
          {label}
        </span>
      )}
      <div className={BODY} ref={bodyRef}>
        {!inside && leftIcon && (
          <span className={ICON} ref={startIconRef}>
            <span className={ICON_INNER}>{leftIcon}</span>
          </span>
        )}
        <div
          ref={hitRef}
          className={HIT}
          style={{
            position: 'relative',
            height: `${Math.max(34, thickness, activeThickness)}px`
          }}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={ariaLabel}
          aria-valuemin={lo}
          aria-valuemax={hi}
          aria-valuenow={current}
          aria-valuetext={label}
          aria-orientation={vertical ? 'vertical' : 'horizontal'}
          aria-disabled={disabled || undefined}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={release}
          onPointerCancel={release}
          onLostPointerCapture={release}
          onTouchStart={onTouchStart}
          onTouchMove={onTouchMove}
          onTouchEnd={onTouchEnd}
          onTouchCancel={onTouchEnd}
          onKeyDown={onKeyDown}
          onFocus={event => {
            motion.current.focused = event.currentTarget.matches(':focus-visible');
            refreshGoal();
          }}
          onBlur={() => {
            motion.current.focused = false;
            refreshGoal();
          }}
        >
          <div className={TRACK} ref={trackRef}>
            {marksFor(TICK)}
            {contentFor(CONTENT)}
            <div className={RANGE} ref={rangeRef}>
              {marksFor(FILL_TICK)}
              {contentFor(FILL_CONTENT)}
            </div>
          </div>
          {thumb && <span className={THUMB} ref={thumbRef} aria-hidden="true" />}
          {place === 'bubble' && (
            <span className={BUBBLE} ref={bubbleRef} aria-hidden="true">
              <span className={BUBBLE_TEXT}>{label}</span>
            </span>
          )}
        </div>
        {!inside && rightIcon && (
          <span className={ICON} ref={endIconRef}>
            <span className={ICON_INNER}>{rightIcon}</span>
          </span>
        )}
      </div>
    </div>
  );
}

export default ElasticSlider;
