import { type Atem } from 'atem-connection'
import { convertOptionsFields, WithDropdownPropertiesPicker } from '../../options/util.js'
import type { CompanionActionDefinitions, JsonValue } from '@companion-module/base'
import type { ModelSpec } from '../../models/index.js'
import {
	CHOICES_KEYTRANS,
	type TrueFalseToggle,
	MaskPropertiesPickers,
	resolveTrueFalseToggle,
} from '../../options/common.js'
import { getUSK, type StateWrapper } from '../../state.js'
import type {
	UpstreamKeyerTypeSettings,
	UpstreamKeyerDVEBase,
	UpstreamKeyerMaskSettings,
} from 'atem-connection/dist/state/video/upstreamKeyers.js'
import { AtemMEPicker, resolveMixEffectIndex } from '../../options/mixEffect.js'
import type { AtemTransitions, TransitionOptions } from '../../transitions.js'
import { AtemTransitionAnimationOptions } from '../../options/fade.js'
import {
	AtemUpstreamKeyerTypePicker,
	AtemUSKFlyKeyPropertiesPickers,
	upstreamKeyerTypeEnumToString,
	type UpstreamKeyerTypeString,
	upstreamKeyerTypeStringToEnum,
	AtemUSKPicker,
	resolveUpstreamKeyerIndex,
} from '../../options/upstreamKeyer.js'
import { AtemKeyFillSourcePicker, AtemKeyCutSourcePicker } from '../../options/commonKeyer.js'
import { parseSourceIdRequired } from '../../options/sources.js'

export type AtemUpstreamKeyerCommonActions = {
	['uskType']: {
		options: {
			mixeffect: number
			key: number
			type: UpstreamKeyerTypeString | JsonValue | undefined
		}
	}
	['uskSource']: {
		options: {
			mixeffect: number
			key: number
			fill: JsonValue
			cut: JsonValue
		}
	}
	['uskOnAir']: {
		options: {
			mixeffect: number
			key: number
			onair: TrueFalseToggle
		}
	}
	['uskMaskLumaChromaPattern']: {
		options: {
			mixeffect: number
			key: number

			properties: Array<'maskEnabled' | 'maskTop' | 'maskBottom' | 'maskLeft' | 'maskRight'>
			maskEnabled: boolean
			maskTop: number
			maskBottom: number
			maskLeft: number
			maskRight: number
		} & TransitionOptions
	}
	['uskFlyKeyLumaChromaPattern']: {
		options: {
			mixeffect: number
			key: number

			properties: Array<'flyEnabled' | 'positionX' | 'positionY' | 'sizeX' | 'sizeY'>
			flyEnabled: boolean
			positionX: number
			positionY: number
			sizeX: number
			sizeY: number
		}
	}
}

export function createUpstreamKeyerCommonActions(
	atem: Atem | undefined,
	model: ModelSpec,
	transitions: AtemTransitions,
	state: StateWrapper,
): CompanionActionDefinitions<AtemUpstreamKeyerCommonActions> {
	if (!model.USKs) {
		return {
			['uskSource']: undefined,
			['uskType']: undefined,
			['uskOnAir']: undefined,
			['uskMaskLumaChromaPattern']: undefined,
			['uskFlyKeyLumaChromaPattern']: undefined,
		}
	}

	return {
		['uskSource']: {
			name: 'Upstream key: Set inputs',
			options: convertOptionsFields({
				mixeffect: AtemMEPicker(model),
				key: AtemUSKPicker(model),
				fill: AtemKeyFillSourcePicker(model, state.state),
				cut: AtemKeyCutSourcePicker(model, state.state),
			}),
			callback: async ({ options }) => {
				const fill = parseSourceIdRequired(options.fill)
				const cut = parseSourceIdRequired(options.cut)
				await Promise.all([
					atem?.setUpstreamKeyerFillSource(
						fill,
						resolveMixEffectIndex(model, options.mixeffect),
						resolveUpstreamKeyerIndex(model, options.key),
					),
					atem?.setUpstreamKeyerCutSource(
						cut,
						resolveMixEffectIndex(model, options.mixeffect),
						resolveUpstreamKeyerIndex(model, options.key),
					),
				])
			},
			learn: ({ options }) => {
				const usk = getUSK(
					state.state,
					resolveMixEffectIndex(model, options.mixeffect),
					resolveUpstreamKeyerIndex(model, options.key),
				)

				if (usk) {
					return {
						cut: usk.cutSource,
						fill: usk.fillSource,
					}
				} else {
					return undefined
				}
			},
		},
		['uskType']: {
			name: 'Upstream key: Set type',
			options: convertOptionsFields({
				mixeffect: AtemMEPicker(model),
				key: AtemUSKPicker(model),
				type: AtemUpstreamKeyerTypePicker(),
			}),
			callback: async ({ options }) => {
				const parsedType = upstreamKeyerTypeStringToEnum(options.type)
				if (parsedType === null) return // Not valid

				await atem?.setUpstreamKeyerType(
					{
						mixEffectKeyType: parsedType,
					},
					resolveMixEffectIndex(model, options.mixeffect),
					resolveUpstreamKeyerIndex(model, options.key),
				)
			},
			learn: ({ options }) => {
				const usk = getUSK(
					state.state,
					resolveMixEffectIndex(model, options.mixeffect),
					resolveUpstreamKeyerIndex(model, options.key),
				)

				if (usk) {
					return {
						type: upstreamKeyerTypeEnumToString(usk.mixEffectKeyType),
					}
				} else {
					return undefined
				}
			},
		},
		['uskOnAir']: {
			name: 'Upstream key: Set OnAir',
			options: convertOptionsFields({
				mixeffect: AtemMEPicker(model),
				key: AtemUSKPicker(model),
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
				const meIndex = resolveMixEffectIndex(model, options.mixeffect)
				const keyIndex = resolveUpstreamKeyerIndex(model, options.key)

				const onAir = resolveTrueFalseToggle(options.onair, getUSK(state.state, meIndex, keyIndex)?.onAir)
				await atem?.setUpstreamKeyerOnAir(onAir, meIndex, keyIndex)
			},
			learn: ({ options }) => {
				const usk = getUSK(
					state.state,
					resolveMixEffectIndex(model, options.mixeffect),
					resolveUpstreamKeyerIndex(model, options.key),
				)

				if (usk) {
					return {
						onair: usk.onAir ? 'true' : 'false',
					}
				} else {
					return undefined
				}
			},
		},
		['uskMaskLumaChromaPattern']: {
			name: 'Upstream key: Set Mask (Luma, Chroma, Pattern)',
			options: convertOptionsFields({
				mixeffect: AtemMEPicker(model),
				key: AtemUSKPicker(model),
				...AtemTransitionAnimationOptions(),
				...WithDropdownPropertiesPicker(MaskPropertiesPickers(16, 9, false)),
			}),
			callback: async ({ options }) => {
				const keyId = resolveUpstreamKeyerIndex(model, options.key)
				const mixEffectId = resolveMixEffectIndex(model, options.mixeffect)
				const newProps: Partial<UpstreamKeyerMaskSettings> = {}

				const props = options.properties
				if (props && Array.isArray(props)) {
					if (props.includes('maskEnabled')) {
						newProps.maskEnabled = options.maskEnabled
					}
					if (props.includes('maskTop')) {
						newProps.maskTop = options.maskTop * 1000
					}
					if (props.includes('maskBottom')) {
						newProps.maskBottom = options.maskBottom * 1000
					}
					if (props.includes('maskLeft')) {
						newProps.maskLeft = options.maskLeft * 1000
					}
					if (props.includes('maskRight')) {
						newProps.maskRight = options.maskRight * 1000
					}
				}

				if (Object.keys(newProps).length === 0) return

				await transitions.runForProperties(
					`me.${mixEffectId}.keyer.${keyId}.maskSettings`,
					async (props) => {
						await atem?.setUpstreamKeyerMaskSettings(props, mixEffectId, keyId)
					},
					options,
					['maskTop', 'maskBottom', 'maskLeft', 'maskRight'],
					newProps,
					getUSK(state.state, mixEffectId, keyId)?.maskSettings,
				)
			},
			learn: ({ options }) => {
				const usk = getUSK(
					state.state,
					resolveMixEffectIndex(model, options.mixeffect),
					resolveUpstreamKeyerIndex(model, options.key),
				)

				if (usk?.maskSettings) {
					return {
						maskEnabled: usk.maskSettings.maskEnabled,
						maskTop: usk.maskSettings.maskTop / 1000,
						maskBottom: usk.maskSettings.maskBottom / 1000,
						maskLeft: usk.maskSettings.maskLeft / 1000,
						maskRight: usk.maskSettings.maskRight / 1000,
					}
				} else {
					return undefined
				}
			},
		},
		['uskFlyKeyLumaChromaPattern']: {
			name: 'Upstream key: Set Flying Key (Luma, Chroma, Pattern)',
			options: convertOptionsFields({
				mixeffect: AtemMEPicker(model),
				key: AtemUSKPicker(model),
				...AtemUSKFlyKeyPropertiesPickers(),
			}),
			callback: async ({ options }) => {
				const keyId = resolveUpstreamKeyerIndex(model, options.key)
				const mixEffectId = resolveMixEffectIndex(model, options.mixeffect)
				const newUSKTypeProps: Partial<UpstreamKeyerTypeSettings> = {}
				const newProps: Partial<UpstreamKeyerDVEBase> = {}

				const props = options.properties
				if (props && Array.isArray(props)) {
					if (props.includes('flyEnabled')) {
						newUSKTypeProps.flyEnabled = options.flyEnabled
					}
					if (props.includes('positionX')) {
						newProps.positionX = options.positionX * 1000
					}
					if (props.includes('positionY')) {
						newProps.positionY = options.positionY * 1000
					}
					if (props.includes('sizeX')) {
						newProps.sizeX = options.sizeX * 1000
					}
					if (props.includes('sizeY')) {
						newProps.sizeY = options.sizeY * 1000
					}
				}

				if (Object.keys(newProps).length === 0 && Object.keys(newUSKTypeProps).length === 0) return

				if (Object.keys(newProps).length > 0) {
					await atem?.setUpstreamKeyerDVESettings(newProps, mixEffectId, keyId)
				}
				if (Object.keys(newUSKTypeProps).length > 0) {
					await atem?.setUpstreamKeyerType(newUSKTypeProps, mixEffectId, keyId)
				}
			},
			learn: ({ options }) => {
				const usk = getUSK(
					state.state,
					resolveMixEffectIndex(model, options.mixeffect),
					resolveUpstreamKeyerIndex(model, options.key),
				)

				if (usk?.dveSettings) {
					return {
						flyEnabled: usk.flyEnabled,
						positionX: usk.dveSettings.positionX / 1000,
						positionY: usk.dveSettings.positionY / 1000,
						sizeX: usk.dveSettings.sizeX / 1000,
						sizeY: usk.dveSettings.sizeY / 1000,
					}
				} else {
					return undefined
				}
			},
		},
	}
}
