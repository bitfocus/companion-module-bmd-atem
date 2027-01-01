import { combineRgb, splitHsl, type CompanionInputFieldDropdown } from '@companion-module/base'
import { Enums, type AtemState, type ColorGeneratorState } from 'atem-connection'
import { colord } from 'colord'
import type { ModelSpec } from '../models/index.js'
import { GetSourcesListForType } from './sources.js'
import { SourcesToChoices } from './util.js'

export function getColorGeneratorPicker(model: ModelSpec, state: AtemState): CompanionInputFieldDropdown<'generator'> {
	const choices = SourcesToChoices(
		GetSourcesListForType(model, state).filter((source) => source.portType === Enums.InternalPortType.ColorGenerator),
	).map((choice) => ({ ...choice, id: choice.id - 2000 }))
	// Keep the one-based generator option used by existing actions; source IDs are 2001/2002.
	return { type: 'dropdown', id: 'generator', label: 'Color generator', choices, default: choices[0]?.id ?? 1 }
}

export function rgbToHsl(color: number): ColorGeneratorState {
	const { h, s, l } = splitHsl(color)
	return { hue: Math.round(h * 10) % 3600, saturation: Math.round(s * 10), luma: Math.round(l * 10) }
}

export function hslToRgb({ hue, saturation, luma }: ColorGeneratorState): number {
	const { r, g, b } = colord({ h: hue / 10, s: saturation / 10, l: luma / 10 }).toRgb()
	return combineRgb(r, g, b)
}
