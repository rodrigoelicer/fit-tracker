import { useEffect, useRef, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { fontSize, NUMBER_FONT_SCALE, numberFont, radius, spacing, useTheme } from '@/constants/theme';

import { IconButton } from './button';
import { stepValue } from './step';
import { Txt } from './txt';

export interface StepperProps {
  /** null = sin valor todavía. */
  value: number | null;
  onChange: (value: number) => void;
  /** Cuánto suma o resta cada toque. Por defecto 1. */
  step?: number;
  min?: number;
  max?: number;
  /** Unidad que se muestra bajo el número, por ejemplo "kg" o "reps". */
  unit?: string;
  /**
   * `lg` y `md` tienen ancho fijo. `stretch` llena la celda en que va y el número toma lo que sobra
   * entre los botones: así caben dos contadores lado a lado en el editor de la serie.
   */
  size?: 'md' | 'lg' | 'stretch';
  /** Nombre del campo para lectores de pantalla, por ejemplo "Peso". */
  label: string;
  /**
   * Se llama cuando el usuario deja el campo vacío. Úsalo en campos opcionales para guardar "sin
   * valor"; si no se pasa, vaciar el campo no cambia el valor.
   */
  onClear?: () => void;
  /**
   * + y − llevan siempre a un múltiplo de `step`: con paso 1, desde 10.5 (escrito o de una sesión
   * anterior) se pasa a 11 o a 10. Lo que se escribe a mano no se toca.
   */
  snapToStep?: boolean;
  /** Abre el teclado en el campo al aparecer. */
  autoFocus?: boolean;
}

/**
 * Número de `stretch`: en una celda de unos 170 dp, con los dos botones. Con la fuente condensada
 * "102.5" cabe a 37 (la misma cifra que 32 en Roboto); el `display` de 40 no cabría.
 */
const STRETCH_FONT_SIZE = Math.round(32 * NUMBER_FONT_SCALE);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function formatNumber(value: number): string {
  return String(Number(value.toFixed(2)));
}

/** Contador con botones − y +. El número también se puede tocar para escribirlo directo. */
export function Stepper({
  value,
  onChange,
  step = 1,
  min = 0,
  max = 9999,
  unit,
  size = 'md',
  label,
  onClear,
  snapToStep = false,
  autoFocus = false,
}: StepperProps) {
  const { colors } = useTheme();
  // Mientras se escribe se muestra el texto tal cual (para poder teclear "11." camino a "11.5").
  const [draft, setDraft] = useState<string | null>(null);

  // Último valor informado. Varios toques seguidos en + o − llegan antes de que la pantalla se
  // vuelva a dibujar con el valor nuevo; si cada toque partiera de `value`, se perderían (en el
  // emulador dos toques rápidos sumaban uno solo).
  const latest = useRef(value);
  useEffect(() => {
    latest.current = value;
  }, [value]);

  const report = (next: number) => {
    latest.current = next;
    onChange(next);
  };

  const bump = (direction: 1 | -1) => {
    // En Android tocar un botón no le quita el foco al campo: sin esto el campo seguiría mostrando
    // lo tecleado aunque el valor ya cambió con + o −.
    setDraft(null);
    const base = latest.current ?? 0;
    report(clamp(stepValue(base, direction, step, snapToStep), min, max));
  };

  // Cada tecla válida se informa de inmediato: si el valor solo se guardara al salir del campo,
  // tocar "Hecho" con el teclado abierto confirmaría la serie con el número anterior.
  const onChangeText = (text: string) => {
    if (text.trim() === '') {
      setDraft(text);
      if (onClear) {
        latest.current = null;
        onClear();
      }
      return;
    }
    const parsed = Number(text.replace(',', '.'));
    if (!Number.isFinite(parsed)) {
      setDraft(text);
      return;
    }
    const clamped = clamp(parsed, min, max);
    // Si se pasó del límite, el campo muestra el valor que de verdad queda guardado.
    setDraft(clamped === parsed ? text : formatNumber(clamped));
    report(clamped);
  };

  const endEditing = () => setDraft(null);

  const stretch = size === 'stretch';
  const buttonSize = size === 'lg' ? 56 : 44;
  const numberSize =
    size === 'lg'
      ? Math.round(fontSize.display * NUMBER_FONT_SCALE)
      : stretch
        ? STRETCH_FONT_SIZE
        : Math.round(fontSize.heading * NUMBER_FONT_SCALE);

  return (
    <View style={[styles.row, stretch && styles.stretchRow]}>
      <IconButton
        icon="remove"
        label={`Decrease ${label.toLowerCase()}`}
        filled
        size={buttonSize}
        onPress={() => bump(-1)}
        disabled={value !== null && value <= min}
      />
      <View
        style={[styles.valueBox, stretch ? styles.stretchValue : { width: size === 'lg' ? 132 : 84 }]}>
        <TextInput
          accessibilityLabel={label}
          keyboardType="decimal-pad"
          autoFocus={autoFocus}
          selectTextOnFocus
          // El número grande ya ocupa todo su espacio: no crece con el tamaño de letra del sistema.
          maxFontSizeMultiplier={1}
          value={draft ?? (value === null ? '' : formatNumber(value))}
          placeholder="–"
          placeholderTextColor={colors.textMuted}
          onChangeText={onChangeText}
          onBlur={endEditing}
          onSubmitEditing={endEditing}
          style={[
            styles.input,
            // La fuente de marcador; sin negrita, que la trae la fuente.
            { color: colors.text, fontSize: numberSize, fontFamily: numberFont, fontWeight: 'normal' },
          ]}
        />
        {unit ? (
          <Txt variant="caption" color="textSecondary" numberOfLines={1}>
            {unit}
          </Txt>
        ) : null}
      </View>
      <IconButton
        icon="add"
        label={`Increase ${label.toLowerCase()}`}
        filled
        size={buttonSize}
        onPress={() => bump(1)}
        disabled={value !== null && value >= max}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  // Menos espacio entre botones y número: en `stretch` cada punto va para el número.
  stretchRow: { alignSelf: 'stretch', gap: spacing.xs },
  // Ancho fijo: un campo de texto sin ancho crece distinto en cada plataforma y empuja el botón +.
  valueBox: {
    alignItems: 'center',
  },
  // En `stretch` el ancho lo da la celda; minWidth 0 deja que se achique en vez de empujar el +.
  stretchValue: { flex: 1, minWidth: 0 },
  input: {
    width: '100%',
    padding: 0,
    textAlign: 'center',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    borderRadius: radius.sm,
  },
});
