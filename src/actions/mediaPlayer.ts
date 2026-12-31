import { Enums, type Atem } from 'atem-connection'
import { convertOptionsFields } from '../options/util.js'
import type { CompanionActionDefinitions } from '@companion-module/base'
import type { ModelSpec } from '../models/index.js'
import { getMediaPlayer } from 'atem-connection/dist/state/util.js'
import { AtemMediaPlayerPicker, resolveMediaPlayerIndex } from '../options/mediaPlayer.js'
import type { StateWrapper } from '../state.js'
import {
	AtemMediaPlayerSourcePickers,
	type MediaPoolSourceOptions,
	parseMediaPoolSource,
} from '../options/mediaPool.js'
import { CHOICES_ON_OFF_TOGGLE, type TrueFalseToggle, resolveTrueFalseToggle } from '../options/common.js'
import { encodeDataUrlForAtem, type StillScaleMode } from '../mediaPoolUpload.js'
import { type InstanceBaseExt, stringifyValueAlways } from '../util.js'

export type AtemMediaPlayerActions = {
	['mediaPlayerSource']: {
		options: {
			mediaplayer: number
		} & MediaPoolSourceOptions
	}
	['mediaPlayerCycle']: {
		options: {
			mediaplayer: number
			direction: 'next' | 'previous'
		}
	}
	['mediaCaptureStill']: {
		options: Record<string, never>
	}
	['mediaDeleteStill']: {
		options: {
			source: number
			defaultClip: boolean // unused
		}
	}
	['mediaUploadStill']: {
		options: {
			source: string | number
			defaultClip: boolean // unused
			image: string
			name: string
			description: string
			scaleMode: StillScaleMode
		}
	}
	['mediaPlayerLoop']: {
		options: {
			mediaplayer: number
			loop: TrueFalseToggle
		}
	}
	['mediaPlayerPlaying']: {
		options: {
			mediaplayer: number
			playing: TrueFalseToggle
		}
	}
	['mediaPlayerAtBeginning']: {
		options: {
			mediaplayer: number
		}
	}
}

export function createMediaPlayerActions(
	instance: InstanceBaseExt,
	atem: Atem | undefined,
	model: ModelSpec,
	state: StateWrapper,
): CompanionActionDefinitions<AtemMediaPlayerActions> {
	if (!model.media.players) {
		return {
			['mediaPlayerSource']: undefined,
			['mediaPlayerCycle']: undefined,
			['mediaCaptureStill']: undefined,
			['mediaDeleteStill']: undefined,
			['mediaUploadStill']: undefined,
			['mediaPlayerLoop']: undefined,
			['mediaPlayerPlaying']: undefined,
			['mediaPlayerAtBeginning']: undefined,
		}
	}
	return {
		['mediaPlayerSource']: {
			name: 'Media player: Set source',
			options: convertOptionsFields({
				mediaplayer: AtemMediaPlayerPicker(model),
				...AtemMediaPlayerSourcePickers(model, state.state),
			}),
			callback: async ({ options }) => {
				const defaultClips = model.media.clips > 0 && options.defaultClip

				const source = parseMediaPoolSource(model, state.state, options.source, defaultClips)
				if (!source) return

				await atem?.setMediaPlayerSource(
					{
						sourceType: source.isClip ? Enums.MediaSourceType.Clip : Enums.MediaSourceType.Still,
						clipIndex: source.slot,
						stillIndex: source.slot,
					},
					resolveMediaPlayerIndex(model, options.mediaplayer),
				)
			},
			learn: ({ options }) => {
				const player = state.state.media.players[resolveMediaPlayerIndex(model, options.mediaplayer)]

				if (player) {
					return {
						source:
							player.sourceType === Enums.MediaSourceType.Clip
								? `clip${player.clipIndex + 1}`
								: `still${player.stillIndex + 1}`,
					}
				} else {
					return undefined
				}
			},
		},
		['mediaPlayerCycle']: {
			name: 'Media player: Cycle source',
			options: convertOptionsFields({
				mediaplayer: AtemMediaPlayerPicker(model),
				direction: {
					type: 'dropdown',
					id: 'direction',
					label: 'Direction',
					default: 'next',
					choices: [
						{
							id: 'next',
							label: 'Next',
						},
						{
							id: 'previous',
							label: 'Previous',
						},
					],
					disableAutoExpression: true, // TODO: Until the options are simplified
				},
			}),
			callback: async ({ options }) => {
				const playerId = resolveMediaPlayerIndex(model, options.mediaplayer)
				const direction = options.direction
				const offset = direction === 'next' ? 1 : -1

				const player = getMediaPlayer(state.state, playerId)
				if (player?.sourceType == Enums.MediaSourceType.Still) {
					const maxIndex = state.state.media.stillPool.length
					let nextIndex = player.stillIndex + offset
					if (nextIndex >= maxIndex) nextIndex = 0
					if (nextIndex < 0) nextIndex = maxIndex - 1

					await atem?.setMediaPlayerSource(
						{
							sourceType: Enums.MediaSourceType.Still,
							stillIndex: nextIndex,
						},
						playerId,
					)
				}
			},
		},
		['mediaCaptureStill']: {
			name: 'Media player: Capture still',
			options: convertOptionsFields({}),
			callback: async () => {
				await atem?.captureMediaPoolStill()
			},
		},
		['mediaDeleteStill']: {
			name: 'Media player: Delete still',
			options: convertOptionsFields({
				...AtemMediaPlayerSourcePickers(model, state.state, false),
			}),
			callback: async ({ options }) => {
				const source = parseMediaPoolSource(model, state.state, options.source, false)
				if (!source) return

				if (source.isClip) return // Unsupported by this action for now

				await atem?.clearMediaPoolStill(source.slot)
			},
		},
		['mediaUploadStill']:
			model.media.stills > 0
				? {
						name: 'Media pool: Upload still',
						description:
							'Upload an image from Companion Image Library (e.g. $(image:logo)) or a base64 data URL (PNG, JPEG, WebP, GIF) to a still slot',
						options: convertOptionsFields({
							...AtemMediaPlayerSourcePickers(model, state.state, false),
							image: {
								type: 'textinput',
								id: 'image',
								label: 'Image (variable or data URL)',
								default: '',
								useVariables: true,
								tooltip: 'Enter a Companion Image Library variable such as $(image:my_logo) or a base64 data URL',
							},
							name: {
								type: 'textinput',
								id: 'name',
								label: 'Name',
								default: '',
								useVariables: true,
								tooltip: 'Optional name shown in the ATEM media pool (defaults to Still #)',
							},
							description: {
								type: 'textinput',
								id: 'description',
								label: 'Description',
								default: '',
								useVariables: true,
							},
							scaleMode: {
								type: 'dropdown',
								id: 'scaleMode',
								label: 'Scaling',
								default: 'Fit',
								choices: [
									{ id: 'Fit', label: 'Fit (letterbox / transparent padding)' },
									{ id: 'Fill', label: 'Fill (crop to cover)' },
									{ id: 'Exact', label: 'Stretch (exact dimensions)' },
								],
								disableAutoExpression: true,
							},
						}),
						callback: async ({ options }) => {
							if (!atem) return

							const source = parseMediaPoolSource(model, state.state, options.source, false)
							if (!source || source.isClip) {
								instance.log(
									'warn',
									`Cannot upload still: invalid still slot "${stringifyValueAlways(options.source)}"`,
								)
								return
							}

							const videoMode = atem.videoMode
							if (!videoMode) {
								instance.log('warn', 'Cannot upload still: ATEM video mode is unknown')
								return
							}

							const imageDataUrl = stringifyValueAlways(options.image)
							const name = stringifyValueAlways(options.name).trim() || `Still ${source.slot + 1}`
							const description = stringifyValueAlways(options.description).trim()

							try {
								const encoded = await encodeDataUrlForAtem(
									imageDataUrl,
									videoMode.width,
									videoMode.height,
									options.scaleMode,
								)
								await atem.uploadStill(source.slot, encoded, name, description)
							} catch (e) {
								const message = e instanceof Error ? e.message : String(e)
								instance.log('error', `Failed to upload still #${source.slot + 1}: ${message}`)
							}
						},
					}
				: undefined,
		['mediaPlayerLoop']: {
			name: 'Media player: Set loop',
			options: convertOptionsFields({
				mediaplayer: AtemMediaPlayerPicker(model),
				loop: {
					id: 'loop',
					type: 'dropdown',
					label: 'Loop',
					default: 'true',
					choices: CHOICES_ON_OFF_TOGGLE,
					disableAutoExpression: true,
				},
			}),
			callback: async ({ options }) => {
				const playerId = resolveMediaPlayerIndex(model, options.mediaplayer)
				const player = getMediaPlayer(state.state, playerId)
				const newVal = resolveTrueFalseToggle(options.loop, player?.loop)
				await atem?.setMediaPlayerSettings({ loop: newVal }, playerId)
			},
			learn: ({ options }) => {
				const player = getMediaPlayer(state.state, resolveMediaPlayerIndex(model, options.mediaplayer))
				if (player) {
					return { loop: player.loop ? 'true' : 'false' }
				} else {
					return undefined
				}
			},
		},
		['mediaPlayerPlaying']: {
			name: 'Media player: Set playing',
			options: convertOptionsFields({
				mediaplayer: AtemMediaPlayerPicker(model),
				playing: {
					id: 'playing',
					type: 'dropdown',
					label: 'Playing',
					default: 'true',
					choices: [
						{ id: 'true', label: 'Play' },
						{ id: 'false', label: 'Stop' },
						{ id: 'toggle', label: 'Toggle' },
					],
					disableAutoExpression: true,
				},
			}),
			callback: async ({ options }) => {
				const playerId = resolveMediaPlayerIndex(model, options.mediaplayer)
				const player = getMediaPlayer(state.state, playerId)
				const newVal = resolveTrueFalseToggle(options.playing, player?.playing)
				await atem?.setMediaPlayerSettings({ playing: newVal }, playerId)
			},
			learn: ({ options }) => {
				const player = getMediaPlayer(state.state, resolveMediaPlayerIndex(model, options.mediaplayer))
				if (player) {
					return { playing: player.playing ? 'true' : 'false' }
				} else {
					return undefined
				}
			},
		},
		['mediaPlayerAtBeginning']: {
			name: 'Media player: Jump to beginning',
			options: convertOptionsFields({
				mediaplayer: AtemMediaPlayerPicker(model),
			}),
			callback: async ({ options }) => {
				const playerId = resolveMediaPlayerIndex(model, options.mediaplayer)
				await atem?.setMediaPlayerSettings({ atBeginning: true }, playerId)
			},
		},
	}
}
