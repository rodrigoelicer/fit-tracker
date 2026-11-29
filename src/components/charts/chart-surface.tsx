import { useState } from 'react';
import { type GestureResponderEvent, StyleSheet, View } from 'react-native';
import Svg from 'react-native-svg';

export interface ChartSurfaceProps {
  height: number;
  /** Dibuja el contenido del SVG conociendo el ancho medido. */
  children: (width: number) => React.ReactNode;
  /** x táctil (en píxeles del gráfico) y ancho medido, al tocar o arrastrar. */
  onTouchX: (x: number, width: number) => void;
}

/**
 * Mide el ancho, dibuja el SVG y pone encima una capa transparente que recibe el toque.
 * La capa cede el gesto si el scroll vertical de la página lo reclama.
 */
export function ChartSurface({ height, children, onTouchX }: ChartSurfaceProps) {
  const [width, setWidth] = useState(0);
  const handle = (event: GestureResponderEvent) => onTouchX(event.nativeEvent.locationX, width);

  return (
    <View style={{ height }} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      {width > 0 ? (
        <>
          <Svg width={width} height={height}>
            {children(width)}
          </Svg>
          <View
            style={StyleSheet.absoluteFill}
            onStartShouldSetResponder={() => true}
            onResponderGrant={handle}
            onResponderMove={handle}
            onResponderTerminationRequest={() => true}
          />
        </>
      ) : null}
    </View>
  );
}

/** Ancho aproximado de una etiqueta del eje, para reservar el margen izquierdo. */
export function axisGutter(labels: readonly string[], charWidth = 7): number {
  const longest = labels.reduce((max, label) => Math.max(max, label.length), 0);
  return Math.ceil(longest * charWidth) + 12;
}
