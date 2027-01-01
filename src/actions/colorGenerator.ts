import type { Atem } from 'atem-connection'
import type { CompanionActionDefinitions } from '@companion-module/base'
import type { ModelSpec } from '../models/index.js'
import type { StateWrapper } from '../state.js'
import { convertOptionsFields } from '../options/util.js'
import { getColorGeneratorPicker, rgbToHsl, hslToRgb } from '../options/colorGenerator.js'

export type AtemColorGeneratorActions = {
	colorGeneratorSetColor: { options: { generator: number; color: number } }
	colorGeneratorSetHsl: { options: { generator: number; hue: number; saturation: number; luma: number } }
}

function validRange(value: number, max: number): boolean {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= max
}

export function createColorGeneratorActions(
	atem: Atem | undefined,
	model: ModelSpec,
	state: StateWrapper,
): CompanionActionDefinitions<AtemColorGeneratorActions> {
	const generator = getColorGeneratorPicker(model, state.state)
	if (!generator.choices.length) return { colorGeneratorSetColor: undefined, colorGeneratorSetHsl: undefined }

	return {
		colorGeneratorSetColor: {
			name: 'Color generator: Set color',
			options: convertOptionsFields({
				generator,
				color: { type: 'colorpicker', id: 'color', label: 'Color', default: 0x000000, returnType: 'number' },
			}),
			callback: async ({ options }) => {
				if (!Number.isInteger(options.color) || !validRange(options.color, 0xffffff)) return
				await atem?.setColorGeneratorColour(rgbToHsl(options.color), options.generator - 1)
			},
			learn: ({ options }) => {
				const color = state.state.colorGenerators?.[options.generator - 1]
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
				if (!validRange(options.hue, 360) || !validRange(options.saturation, 100) || !validRange(options.luma, 100))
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
				const color = state.state.colorGenerators?.[options.generator - 1]
				return color ? { hue: color.hue / 10, saturation: color.saturation / 10, luma: color.luma / 10 } : undefined
			},
		},
	}
}
