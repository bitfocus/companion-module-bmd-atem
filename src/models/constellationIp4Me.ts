import { generateOutputs, type ModelSpec } from './types.js'
import { Enums } from 'atem-connection'
import {
	AUDIO_ROUTING_OUTPUT_HEADPHONES,
	AUDIO_ROUTING_SOURCE_MONITOR,
	AUDIO_ROUTING_SOURCE_NO_AUDIO,
	AUDIO_ROUTING_SOURCE_PROGRAM,
	generateAuxRoutingOutputs,
	generateInputRoutingSources,
	generateMediaPlayerRoutingSources,
	generateMixMinusRoutingSources,
	generateTalkbackRoutingSources,
	generateUsbRoutingOutputs,
	generateUsbRoutingSources,
} from './util/audioRouting.js'
import { generateFairlightInputMediaPlayer, generateFairlightInputsOfType } from './util/fairlight.js'
import { VideoInputGenerator } from './util/videoInput.js'

export const ModelSpecConstellationIP4ME: ModelSpec = {
	id: 34 as Enums.Model, // TODO - replace once atem-connection has an enum value for this model
	label: '4 M/E Constellation IP',
	outputs: generateOutputs('Output', 32),
	MEs: 4,
	USKs: 4,
	DSKs: 4,
	MVs: 4,
	multiviewerFullGrid: true,
	multiviewerOverlay: true,
	DVEs: 4,
	SSrc: 2,
	superSourceBoxBorder: true,
	macros: 100,
	displayClock: 1,
	media: {
		players: 4,
		stills: 96,
		clips: 4,
		captureStills: true,
	},
	streaming: false,
	recording: false,
	recordISO: false,
	inputs: VideoInputGenerator.begin({
		meCount: 4,
		baseSourceAvailability:
			Enums.SourceAvailability.Auxiliary |
			Enums.SourceAvailability.Multiviewer |
			Enums.SourceAvailability.SuperSourceBox |
			Enums.SourceAvailability.SuperSourceArt,
	})
		.addInternalColorsAndBlack()
		.addExternalInputs(32)
		.addMediaPlayers(4)
		.addUpstreamKeyMasks(16)
		.addDownstreamKeyMasks(4)
		.addCleanFeeds(12)
		.addAuxiliaryOutputs(32)
		.addSuperSource(2)
		.addProgramPreview()
		.addMultiviewers(4, Enums.SourceAvailability.WebcamOut)
		.generate(),
	fairlightAudio: {
		monitor: 'split',
		inputs: [
			...generateFairlightInputsOfType(1, 32, Enums.ExternalPortType.SDI),
			...generateFairlightInputMediaPlayer(4),
		],
		audioRouting: {
			sources: [
				AUDIO_ROUTING_SOURCE_NO_AUDIO,
				...generateInputRoutingSources(32, false, true),
				...generateMediaPlayerRoutingSources(4),
				...generateTalkbackRoutingSources(false, false),
				AUDIO_ROUTING_SOURCE_MONITOR,
				AUDIO_ROUTING_SOURCE_PROGRAM,
				...generateMixMinusRoutingSources(32),
				...generateUsbRoutingSources(16), // Guess: halved from the Plus (132ch vs 68ch mixer)
			],
			outputs: [
				//
				...generateAuxRoutingOutputs(32),
				AUDIO_ROUTING_OUTPUT_HEADPHONES,
				...generateUsbRoutingOutputs(16), // Guess: halved from the Plus
			],
		},
	},
}
