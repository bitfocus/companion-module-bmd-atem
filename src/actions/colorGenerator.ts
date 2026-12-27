import { Enums, type Atem, type ColorGeneratorState } from 'atem-connection'
import type { CompanionActionDefinitions } from '@companion-module/base'
import type { ModelSpec } from '../models/index.js'
import type { StateWrapper } from '../state.js'
import { convertOptionsFields } from '../options/util.js'

export type AtemColorGeneratorActions = {
	colorGeneratorSetColor: { options: { generator: number; color: number } }
	colorGeneratorSetHsl: { options: { generator: number; hue: number; saturation: number; luma: number } }
}

function rgbToHsl(color: number): ColorGeneratorState {
	const r = ((color >> 16) & 255) / 255
	const g = ((color >> 8) & 255) / 255
	const b = (color & 255) / 255
	const max = Math.max(r, g, b)
	const min = Math.min(r, g, b)
	const delta = max - min
	const lightness = (max + min) / 2
	let hue = 0
	let saturation = 0
	if (delta > 0) {
		saturation = delta / (1 - Math.abs(2 * lightness - 1))
		if (max === r) hue = ((g - b) / delta) % 6
		else if (max === g) hue = (b - r) / delta + 2
		else hue = (r - g) / delta + 4
		hue = (hue * 60 + 360) % 360
	}
	return {
		hue: Math.round(hue * 10) % 3600,
		saturation: Math.min(1000, Math.round(saturation * 1000)),
		luma: Math.round(lightness * 1000),
	}
}

function hslToRgb({ hue, saturation, luma }: ColorGeneratorState): number {
	const h = (hue % 3600) / 600
	const s = saturation / 1000
	const l = luma / 1000
	const c = (1 - Math.abs(2 * l - 1)) * s
	const x = c * (1 - Math.abs((h % 2) - 1))
	const m = l - c / 2
	const rgb = [
		[c, x, 0],
		[x, c, 0],
		[0, c, x],
		[0, x, c],
		[x, 0, c],
		[c, 0, x],
	][Math.floor(h)]
	return rgb.reduce((result, component) => (result << 8) | Math.round((component + m) * 255), 0)
}

function validRange(value: number, max: number): boolean {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
}

export function createColorGeneratorActions(
	atem: Atem | undefined,
	model: ModelSpec,
	state: StateWrapper,
): CompanionActionDefinitions<AtemColorGeneratorActions> {
	const choices = [1, 2]
		.filter((id) =>
			model.inputs.some((input) => input.id === 2000 + id && input.portType === Enums.InternalPortType.ColorGenerator),
		)
		.map((id) => ({ id, label: `Color ${id}` }))
	if (!choices.length) return { colorGeneratorSetColor: undefined, colorGeneratorSetHsl: undefined }

	const generator = {
		type: 'dropdown' as const,
		id: 'generator' as const,
		label: 'Color generator',
		choices,
		default: choices[0].id,
	}
	const validGenerator = (id: number) => choices.some((choice) => choice.id === id)
	return {
		colorGeneratorSetColor: {
			name: 'Color generator: Set color',
			options: convertOptionsFields({
				generator,
				color: { type: 'colorpicker', id: 'color', label: 'Color', default: 0x000000, returnType: 'number' },
			}),
			callback: async ({ options }) => {
				if (
					!validGenerator(options.generator) ||
					!Number.isInteger(options.color) ||
					!validRange(options.color, 0xffffff)
				)
					return
				await atem?.setColorGeneratorColour(rgbToHsl(options.color), options.generator - 1)
			},
			learn: ({ options }) => {
				const color = validGenerator(options.generator)
					? state.state.colorGenerators?.[options.generator - 1]
					: undefined
				return color ? { color: hslToRgb(color) } : undefined
			},
		},
		colorGeneratorSetHsl: {
			name: 'Color generator: Set hue, saturation and luminance',
			options: convertOptionsFields({
				generator,
				hue: { type: 'number', id: 'hue', label: 'Hue (degrees)', default: 0, min: 0, max: 360, step: 0.1 },
				saturation: {
					type: 'number',
					id: 'saturation',
					label: 'Saturation (%)',
					default: 100,
					min: 0,
					max: 100,
					step: 0.1,
				},
				luma: { type: 'number', id: 'luma', label: 'Luminance (%)', default: 50, min: 0, max: 100, step: 0.1 },
			}),
			callback: async ({ options }) => {
				if (
					!validGenerator(options.generator) ||
					!validRange(options.hue, 360) ||
					!validRange(options.saturation, 100) ||
					!validRange(options.luma, 100)
				)
					return
				await atem?.setColorGeneratorColour(
					{
						hue: Math.round(options.hue * 10),
						saturation: Math.round(options.saturation * 10),
						luma: Math.round(options.luma * 10),
					},
					options.generator - 1,
				)
			},
			learn: ({ options }) => {
				const color = validGenerator(options.generator)
					? state.state.colorGenerators?.[options.generator - 1]
					: undefined
				return color ? { hue: color.hue / 10, saturation: color.saturation / 10, luma: color.luma / 10 } : undefined
			},
		},
	}
}
