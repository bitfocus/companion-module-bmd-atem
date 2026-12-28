import type { CompanionFeedbackDefinitions } from '@companion-module/base'
import type { ModelSpec } from '../models/index.js'
import { getColorGeneratorPicker, hslToRgb } from '../options/colorGenerator.js'
import { convertOptionsFields } from '../options/util.js'
import type { StateWrapper } from '../state.js'

export type AtemColorGeneratorFeedbacks = {
	colorGeneratorColor: { type: 'advanced'; options: { generator: number } }
}

export function createColorGeneratorFeedbacks(
	model: ModelSpec,
	state: StateWrapper,
): CompanionFeedbackDefinitions<AtemColorGeneratorFeedbacks> {
	const generator = getColorGeneratorPicker(model, state.state)
	return {
		colorGeneratorColor: generator.choices.length
			? {
					type: 'advanced',
					name: 'Color generator: Show current color',
					options: convertOptionsFields({ generator }),
					affectedProperties: ['bgcolor'],
					callback: ({ options }) => {
						const color = state.state.colorGenerators?.[options.generator - 1]
						return color ? { bgcolor: hslToRgb(color) } : {}
					},
				}
			: undefined,
	}
}
