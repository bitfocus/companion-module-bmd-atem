import type {
	CompanionInputFieldDropdown,
	CompanionInputFieldNumber,
	CompanionPresetLocalVariableInputField,
} from '@companion-module/base'
import type { ModelSpec } from '../models/types.js'
import { AtemMEPicker } from '../options/mixEffect.js'

/**
 * The input field of an action option, for editing a preset local variable with.
 * The variable gives the id and default, and the properties which only apply to an action option are dropped
 */
export function toPresetVariableInput(
	field: CompanionInputFieldDropdown<string, string | number> | CompanionInputFieldNumber<string>,
): CompanionPresetLocalVariableInputField {
	const {
		id: _id,
		default: _default,
		isVisibleExpression: _isVisibleExpression,
		allowInvalidValues: _allowInvalidValues,
		expressionDescription: _expressionDescription,
		disableAutoExpression: _disableAutoExpression,
		...input
	} = field
	return input
}

/** The input for an M/E variable. Unlike the action option it is shown with only one M/E, so the variable isn't left as plain text */
export function presetMixEffectInput(model: ModelSpec): CompanionPresetLocalVariableInputField {
	return toPresetVariableInput(AtemMEPicker(model))
}
