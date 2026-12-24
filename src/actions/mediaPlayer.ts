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
import type { StillFillMode } from '../stillUpload.js'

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
			source: number
			defaultClip: boolean // unused
			image: string
			name: string
			fillMode: StillFillMode
			force: boolean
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
		['mediaUploadStill']: {
			name: 'Media pool: Upload still',
			description: 'Upload an image to a still slot in the media pool. The upload can take several seconds',
			options: convertOptionsFields({
				...AtemMediaPlayerSourcePickers(model, state.state, false),
				image: {
					id: 'image',
					type: 'textinput',
					label: 'Image',
					description:
						'A data url of a PNG or JPEG image (data:image/png;base64,...). Use a variable or expression referencing an image, rather than pasting the image here',
					default: '',
					useVariables: true,
				},
				name: {
					id: 'name',
					type: 'textinput',
					label: 'Name',
					description: 'The name to give the still in the media pool',
					default: '',
					useVariables: true,
				},
				fillMode: {
					id: 'fillMode',
					type: 'dropdown',
					label: 'Scaling',
					description: 'How to scale the image when it does not match the resolution of the switcher',
					default: 'fit',
					choices: [
						{ id: 'fit', label: 'Fit (letterbox with transparency)' },
						{ id: 'fill', label: 'Fill (crop to fill the frame)' },
						{ id: 'stretch', label: 'Stretch' },
					],
					disableAutoExpression: true,
				},
				force: {
					id: 'force',
					type: 'checkbox',
					label: 'Force upload',
					description: 'Upload even if this image was already uploaded to the slot, and is unchanged',
					default: false,
					disableAutoExpression: true,
				},
			}),
			callback: async ({ options }) => {
				const source = parseMediaPoolSource(model, state.state, options.source, false)
				if (!source || source.isClip) return

				const dataUrl = String(options.image ?? '').trim()
				if (!dataUrl) throw new Error('No image provided')

				await state.stillUploader.upload(atem, state, {
					slot: source.slot,
					dataUrl,
					name: String(options.name ?? '').trim() || `Still ${source.slot + 1}`,
					fillMode: options.fillMode,
					force: !!options.force,
				})
			},
		},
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
