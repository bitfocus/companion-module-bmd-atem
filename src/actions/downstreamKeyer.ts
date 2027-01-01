import { type Atem } from 'atem-connection'
import { convertOptionsFields, WithDropdownPropertiesPicker } from '../options/util.js'
import type { CompanionActionDefinitions, JsonValue } from '@companion-module/base'
import type { ModelSpec } from '../models/index.js'
import {
	CHOICES_KEYTRANS,
	CHOICES_ON_OFF_TOGGLE,
	type TrueFalseToggle,
	AtemRatePicker,
	MaskPropertiesPickers,
} from '../options/common.js'
import type { DownstreamKeyerMask, DownstreamKeyerGeneral } from 'atem-connection/dist/state/video/downstreamKeyers.js'
import { getDSK, type StateWrapper } from '../state.js'
import {
	AtemDSKPicker,
	AtemDSKPreMultipliedKeyPropertiesPickers,
	resolveDownstreamKeyerIndex,
} from '../options/downstreamKeyer.js'
import { AtemKeyFillSourcePicker, AtemKeyCutSourcePicker } from '../options/commonKeyer.js'
import { parseSourceIdRequired } from '../options/sources.js'
import type { AtemTransitions, TransitionOptions } from '../transitions.js'
import { AtemTransitionAnimationOptions } from '../options/fade.js'

export type AtemDownstreamKeyerActions = {
	['dskSource']: {
		options: {
			key: number
			fill: JsonValue
			cut: JsonValue
		}
	}
	['dskRate']: {
		options: {
			key: number
			rate: number
		}
	}
	['dskMask']: {
		options: {
			key: number

			properties: Array<'maskEnabled' | 'maskTop' | 'maskBottom' | 'maskLeft' | 'maskRight'>
			maskEnabled: boolean
			maskTop: number
			maskBottom: number
			maskLeft: number
			maskRight: number
		} & TransitionOptions
	}
	['dskPreMultipliedKey']: {
		options: {
			key: number

			properties: Array<'preMultiply' | 'clip' | 'gain' | 'invert'>
			preMultiply: boolean
			clip: number
			gain: number
			invert: boolean
		} & TransitionOptions
	}
	['dskAuto']: {
		options: {
			downstreamKeyerId: number
			onair: TrueFalseToggle
		}
	}
	['dskOnAir']: {
		options: {
			key: number
			onair: TrueFalseToggle
		}
	}
	['dskTie']: {
		options: {
			key: number
			state: TrueFalseToggle
		}
	}
}

export function createDownstreamKeyerActions(
	atem: Atem | undefined,
	model: ModelSpec,
	transitions: AtemTransitions,
	state: StateWrapper,
): CompanionActionDefinitions<AtemDownstreamKeyerActions> {
	if (!model.DSKs) {
		return {
			['dskSource']: undefined,
			['dskRate']: undefined,
			['dskMask']: undefined,
			['dskPreMultipliedKey']: undefined,
			['dskAuto']: undefined,
			['dskOnAir']: undefined,
			['dskTie']: undefined,
		}
	}
	return {
		['dskSource']: {
			name: 'Downstream key: Set inputs',
			options: convertOptionsFields({
				key: AtemDSKPicker(model, 'key'),
				fill: AtemKeyFillSourcePicker(model, state.state),
				cut: AtemKeyCutSourcePicker(model, state.state),
			}),
			callback: async ({ options }) => {
				const fill = parseSourceIdRequired(options.fill)
				const cut = parseSourceIdRequired(options.cut)
				await Promise.all([
					atem?.setDownstreamKeyFillSource(fill, resolveDownstreamKeyerIndex(model, options.key)),
					atem?.setDownstreamKeyCutSource(cut, resolveDownstreamKeyerIndex(model, options.key)),
				])
			},
			learn: ({ options }) => {
				const dsk = getDSK(state.state, resolveDownstreamKeyerIndex(model, options.key))

				if (dsk?.sources) {
					return {
						fill: dsk.sources.fillSource,
						cut: dsk.sources.cutSource,
					}
				} else {
					return undefined
				}
			},
		},
		['dskRate']: {
			name: 'Downstream key: Set Rate',
			options: convertOptionsFields({
				key: AtemDSKPicker(model, 'key'),
				rate: AtemRatePicker('Rate'),
			}),
			callback: async ({ options }) => {
				await atem?.setDownstreamKeyRate(options.rate, resolveDownstreamKeyerIndex(model, options.key))
			},
			learn: ({ options }) => {
				const dsk = getDSK(state.state, resolveDownstreamKeyerIndex(model, options.key))

				if (dsk?.properties) {
					return {
						rate: dsk.properties.rate,
					}
				} else {
					return undefined
				}
			},
		},
		['dskMask']: {
			name: 'Downstream key: Set Mask',
			options: convertOptionsFields({
				key: AtemDSKPicker(model, 'key'),
				...AtemTransitionAnimationOptions(),
				...WithDropdownPropertiesPicker(MaskPropertiesPickers(16, 9, false)),
			}),
			callback: async ({ options }) => {
				const keyId = resolveDownstreamKeyerIndex(model, options.key)
				const newProps: Partial<DownstreamKeyerMask> = {}

				const props = options.properties
				if (props && Array.isArray(props)) {
					if (props.includes('maskEnabled')) {
						newProps.enabled = options.maskEnabled
					}
					if (props.includes('maskTop')) {
						newProps.top = options.maskTop * 1000
					}
					if (props.includes('maskBottom')) {
						newProps.bottom = options.maskBottom * 1000
					}
					if (props.includes('maskLeft')) {
						newProps.left = options.maskLeft * 1000
					}
					if (props.includes('maskRight')) {
						newProps.right = options.maskRight * 1000
					}
				}

				if (Object.keys(newProps).length === 0) return

				await transitions.runForProperties(
					`dsk.${keyId}.mask`,
					async (props) => {
						await atem?.setDownstreamKeyMaskSettings(props, keyId)
					},
					options,
					['top', 'bottom', 'left', 'right'],
					newProps,
					getDSK(state.state, keyId)?.properties?.mask,
				)
			},
			learn: ({ options }) => {
				const dsk = getDSK(state.state, resolveDownstreamKeyerIndex(model, options.key))

				if (dsk?.properties?.mask) {
					return {
						maskEnabled: dsk.properties.mask.enabled,
						maskTop: dsk.properties.mask.top / 1000,
						maskBottom: dsk.properties.mask.bottom / 1000,
						maskLeft: dsk.properties.mask.left / 1000,
						maskRight: dsk.properties.mask.right / 1000,
					}
				} else {
					return undefined
				}
			},
		},
		['dskPreMultipliedKey']: {
			name: 'Downstream key: Set Pre Multiplied Key',
			options: convertOptionsFields({
				key: AtemDSKPicker(model, 'key'),
				...AtemTransitionAnimationOptions(),
				...AtemDSKPreMultipliedKeyPropertiesPickers(),
			}),
			callback: async ({ options }) => {
				const keyId = resolveDownstreamKeyerIndex(model, options.key)
				const newProps: Partial<DownstreamKeyerGeneral> = {}

				const props = options.properties
				if (props && Array.isArray(props)) {
					if (props.includes('preMultiply')) {
						newProps.preMultiply = options.preMultiply
					}
					if (props.includes('clip')) {
						newProps.clip = options.clip * 10
					}
					if (props.includes('gain')) {
						newProps.gain = options.gain * 10
					}
					if (props.includes('invert')) {
						newProps.invert = options.invert
					}
				}

				if (Object.keys(newProps).length === 0) return

				await transitions.runForProperties(
					`dsk.${keyId}.general`,
					async (props) => {
						await atem?.setDownstreamKeyGeneralProperties(props, keyId)
					},
					options,
					['clip', 'gain'],
					newProps,
					getDSK(state.state, keyId)?.properties,
				)
			},
			learn: ({ options }) => {
				const dsk = getDSK(state.state, resolveDownstreamKeyerIndex(model, options.key))

				if (dsk?.properties) {
					return {
						preMultiply: dsk.properties.preMultiply,
						clip: dsk.properties.clip / 10,
						gain: dsk.properties.gain / 10,
						invert: dsk.properties.invert,
					}
				} else {
					return undefined
				}
			},
		},
		['dskAuto']: {
			name: 'Downstream key: Run AUTO Transition',
			options: convertOptionsFields({
				downstreamKeyerId: AtemDSKPicker(model, 'downstreamKeyerId'),
				onair: {
					id: 'onair',
					type: 'dropdown',
					label: 'On Air',
					default: 'toggle',
					choices: CHOICES_KEYTRANS,
					disableAutoExpression: true, // TODO: Until the options are simplified
				},
			}),
			callback: async ({ options }) => {
				const onair = options.onair
				const towardOnAir = onair === 'toggle' ? undefined : onair === 'true'
				await atem?.autoDownstreamKey(options.downstreamKeyerId - 1, towardOnAir)
			},
		},
		['dskOnAir']: {
			name: 'Downstream key: Set OnAir',
			options: convertOptionsFields({
				key: AtemDSKPicker(model, 'key'),
				onair: {
					id: 'onair',
					type: 'dropdown',
					label: 'On Air',
					default: 'true',
					choices: CHOICES_KEYTRANS,
					disableAutoExpression: true, // TODO: Until the options are simplified
				},
			}),
			callback: async ({ options }) => {
				const keyIndex = resolveDownstreamKeyerIndex(model, options.key)
				if (options.onair === 'toggle') {
					const dsk = getDSK(state.state, keyIndex)
					await atem?.setDownstreamKeyOnAir(!dsk?.onAir, keyIndex)
				} else {
					await atem?.setDownstreamKeyOnAir(options.onair === 'true', keyIndex)
				}
			},
			learn: ({ options }) => {
				const dsk = getDSK(state.state, resolveDownstreamKeyerIndex(model, options.key))

				if (dsk) {
					return {
						onair: dsk.onAir ? 'true' : 'false',
					}
				} else {
					return undefined
				}
			},
		},
		['dskTie']: {
			name: 'Downstream key: Set Tied',
			options: convertOptionsFields({
				key: AtemDSKPicker(model, 'key'),
				state: {
					id: 'state',
					type: 'dropdown',
					label: 'State',
					default: 'true',
					choices: CHOICES_ON_OFF_TOGGLE,
					disableAutoExpression: true, // TODO: Until the options are simplified
				},
			}),
			callback: async ({ options }) => {
				const keyIndex = resolveDownstreamKeyerIndex(model, options.key)
				if (options.state === 'toggle') {
					const dsk = getDSK(state.state, keyIndex)
					await atem?.setDownstreamKeyTie(!dsk?.properties?.tie, keyIndex)
				} else {
					await atem?.setDownstreamKeyTie(options.state === 'true', keyIndex)
				}
			},
			learn: ({ options }) => {
				const dsk = getDSK(state.state, resolveDownstreamKeyerIndex(model, options.key))

				if (dsk?.properties) {
					return {
						state: dsk.properties.tie ? 'true' : 'false',
					}
				} else {
					return undefined
				}
			},
		},
	}
}
