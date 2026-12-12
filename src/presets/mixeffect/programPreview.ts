import type { CompanionPresetGroup, CompanionButtonStyleProps } from '@companion-module/base'
import type { SourceInfo } from '../../options/sources.js'
import { SourcesToChoices } from '../../options/util.js'
import { presetMixEffectInput } from '../variableInput.js'
import type { PresetsBuilderContext } from '../context.js'
import type { AtemSchema } from '../../schema.js'

export function createProgramPreviewPresets(
	context: PresetsBuilderContext,
	pstSize: CompanionButtonStyleProps['size'],
	pstText: string,
	meSources: SourceInfo[],
): void {
	const groups: CompanionPresetGroup<AtemSchema>[] = []
	context.sections.push({
		id: 'programPreview',
		name: `MixEffect Program/Preview`,
		definitions: groups,
	})

	const meInput = presetMixEffectInput(context.model)
	const sourceInput = { type: 'dropdown', label: 'Input', choices: SourcesToChoices(meSources) } as const

	context.definitions[`preview_me`] = {
		name: `Preview button for X`,
		type: 'simple',
		style: {
			text: `$(atem:${pstText}$(local:input))`,
			size: pstSize,
			color: 0xffffff,
			bgcolor: 0x000000,
		},
		feedbacks: [
			{
				feedbackId: 'preview',
				options: {
					mixeffect: { isExpression: true, value: '$(local:me)' },
					input: { isExpression: true, value: '$(local:input)' },
				},
				style: {
					bgcolor: 0x00ff00,
					color: 0xffffff,
				},
			},
		],
		steps: [
			{
				down: [
					{
						actionId: 'preview',
						options: {
							mixeffect: { isExpression: true, value: '$(local:me)' },
							input: { isExpression: true, value: '$(local:input)' },
						},
					},
				],
				up: [],
			},
		],
		localVariables: [
			{
				variableType: 'simple',
				variableName: 'me',
				startupValue: 1,
				input: meInput,
			},
			{
				variableType: 'simple',
				variableName: 'input',
				startupValue: meSources[0]?.id ?? 0,
				input: sourceInput,
			},
		],
	}
	context.definitions[`program_me`] = {
		name: `Program button for X`,
		type: 'simple',
		style: {
			text: `$(atem:${pstText}$(local:input))`,
			size: pstSize,
			color: 0xffffff,
			bgcolor: 0x000000,
		},
		feedbacks: [
			{
				feedbackId: 'program',
				options: {
					mixeffect: { isExpression: true, value: '$(local:me)' },
					input: { isExpression: true, value: '$(local:input)' },
				},
				style: {
					bgcolor: 0xff0000,
					color: 0xffffff,
				},
			},
		],
		steps: [
			{
				down: [
					{
						actionId: 'program',
						options: {
							mixeffect: { isExpression: true, value: '$(local:me)' },
							input: { isExpression: true, value: '$(local:input)' },
						},
					},
				],
				up: [],
			},
		],
		localVariables: [
			{
				variableType: 'simple',
				variableName: 'me',
				startupValue: 1,
				input: meInput,
			},
			{
				variableType: 'simple',
				variableName: 'input',
				startupValue: meSources[0]?.id ?? 0,
				input: sourceInput,
			},
		],
	}
	context.definitions[`preview_me_program_feedback`] = {
		name: `Preview button with Program feedback for X`,
		type: 'simple',
		style: {
			text: `$(atem:${pstText}$(local:input))`,
			size: pstSize,
			color: 0xffffff,
			bgcolor: 0x000000,
		},
		feedbacks: [
			{
				feedbackId: 'preview',
				options: {
					mixeffect: { isExpression: true, value: '$(local:me)' },
					input: { isExpression: true, value: '$(local:input)' },
				},
				style: {
					bgcolor: 0x00ff00,
					color: 0xffffff,
				},
			},
			{
				feedbackId: 'program',
				options: {
					mixeffect: { isExpression: true, value: '$(local:me)' },
					input: { isExpression: true, value: '$(local:input)' },
				},
				style: {
					bgcolor: 0xff0000,
					color: 0xffffff,
				},
			},
		],
		steps: [
			{
				down: [
					{
						actionId: 'preview',
						options: {
							mixeffect: { isExpression: true, value: '$(local:me)' },
							input: { isExpression: true, value: '$(local:input)' },
						},
					},
				],
				up: [],
			},
		],
		localVariables: [
			{
				variableType: 'simple',
				variableName: 'me',
				startupValue: 1,
				input: meInput,
			},
			{
				variableType: 'simple',
				variableName: 'input',
				startupValue: meSources[0]?.id ?? 0,
				input: sourceInput,
			},
		],
	}

	for (let me = 0; me < context.model.MEs; ++me) {
		groups.push(
			{
				id: `program_me_${me}`,
				name: `Program (M/E ${me + 1})`,
				type: 'template',
				presetId: 'program_me',
				templateVariableName: 'input',
				templateValues: meSources.map((src) => ({
					name: `Program button for ${src.shortName}`,
					value: src.id,
				})),
				commonVariableValues: {
					me: me + 1,
				},
			},
			{
				id: `preview_me_${me}`,
				name: `Preview (M/E ${me + 1})`,
				type: 'template',
				presetId: 'preview_me',
				templateVariableName: 'input',
				templateValues: meSources.map((src) => ({
					name: `Preview button for ${src.shortName}`,
					value: src.id,
				})),
				commonVariableValues: {
					me: me + 1,
				},
			},
			{
				id: `preview_me_program_feedback_${me}`,
				name: `Preview with Program feedback (M/E ${me + 1})`,
				type: 'template',
				presetId: 'preview_me_program_feedback',
				templateVariableName: 'input',
				templateValues: meSources.map((src) => ({
					name: `Preview button with Program feedback for ${src.shortName}`,
					value: src.id,
				})),
				commonVariableValues: {
					me: me + 1,
				},
			},
		)
	}
}
