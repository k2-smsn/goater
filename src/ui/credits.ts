// CREDITS
// Everyone whose work is in the game, in the order in which the window shows them. `CREDITS.md`
// says more about each recording, and a test keeps both lists the same.

export interface Credit {
  title: string;
  url: string;
  author: string;

  // The person behind the microphone, when it was not the author.
  recordedBy?: string;
  licence: keyof typeof LICENCES;
}

export interface CreditGroup {
  heading: string;
  credits: readonly Credit[];
}

export const LICENCES = {
  'CC0 1.0': 'https://creativecommons.org/publicdomain/zero/1.0/',
  'CC BY 4.0': 'https://creativecommons.org/licenses/by/4.0/',
  MIT: 'https://github.com/mrdoob/three.js/blob/dev/LICENSE',
} as const;

export const RECORDINGS: readonly CreditGroup[] = [
  {
    heading: 'The field at night',
    credits: [
      {
        title: 'VOC_190218-1344-1_PH_Cricket.wav',
        url: 'https://freesound.org/people/kevp888/sounds/465509/',
        author: 'kevp888 (Kevin Luce)',
        licence: 'CC BY 4.0',
      },
      {
        title: 'VOC_190218-1344-2_PH_Cricket.wav',
        url: 'https://freesound.org/people/kevp888/sounds/465510/',
        author: 'kevp888 (Kevin Luce)',
        licence: 'CC BY 4.0',
      },
      {
        title: 'VOC_190218-1345_PH_Cricket.wav',
        url: 'https://freesound.org/people/kevp888/sounds/465511/',
        author: 'kevp888 (Kevin Luce)',
        licence: 'CC BY 4.0',
      },
      {
        title: '210915-1876_PH_Tokay_gecko.wav',
        url: 'https://freesound.org/people/kevp888/sounds/587213/',
        author: 'kevp888 (Kevin Luce)',
        recordedBy: 'Neil Francis Tribucio',
        licence: 'CC BY 4.0',
      },
      {
        title: 'Wind blowing in the grass in the Land of Fire (Argentina)',
        url: 'https://freesound.org/people/felix.blume/sounds/187243/',
        author: 'felix.blume',
        licence: 'CC0 1.0',
      },
    ],
  },
  {
    heading: 'The goats',
    credits: [
      {
        title: 'Single Goat Bleating 2x',
        url: 'https://freesound.org/people/Kinoton/sounds/581240/',
        author: 'Kinoton',
        licence: 'CC0 1.0',
      },
      {
        title: 'Happy Goat',
        url: 'https://freesound.org/people/poodaddy69/sounds/495688/',
        author: 'poodaddy69',
        licence: 'CC0 1.0',
      },
    ],
  },
  {
    heading: 'The steps',
    credits: [
      {
        title: 'steps on wet field.wav',
        url: 'https://freesound.org/people/bruno.auzet/sounds/670305/',
        author: 'bruno.auzet',
        licence: 'CC0 1.0',
      },
      {
        title: 'steps on wet area.wav',
        url: 'https://freesound.org/people/bruno.auzet/sounds/670304/',
        author: 'bruno.auzet',
        licence: 'CC0 1.0',
      },
      {
        title: 'rubber boots in mud.wav',
        url: 'https://freesound.org/people/bruno.auzet/sounds/670850/',
        author: 'bruno.auzet',
        licence: 'CC0 1.0',
      },
      {
        title: 'air_mattress_steps_dry.wav',
        url: 'https://freesound.org/people/j1987/sounds/532127/',
        author: 'j1987',
        licence: 'CC0 1.0',
      },
      {
        title: 'Wet Sponge Squeezed 03.wav',
        url: 'https://freesound.org/people/LilMati/sounds/516156/',
        author: 'LilMati',
        licence: 'CC0 1.0',
      },
      {
        title: 'Hiking Boot Footsteps on Wooden Planks',
        url: 'https://freesound.org/people/Fission9/sounds/521589/',
        author: 'Fission9',
        licence: 'CC0 1.0',
      },
    ],
  },
  {
    heading: 'The monster',
    credits: [
      {
        title: 'Lion loud.mp3',
        url: 'https://freesound.org/people/Bidone/sounds/69570/',
        author: 'Bidone',
        licence: 'CC0 1.0',
      },
      {
        title: 'Angry tiger.wav',
        url: 'https://freesound.org/people/schots/sounds/439280/',
        author: 'schots',
        licence: 'CC0 1.0',
      },
      {
        title: 'Tiger Roar',
        url: 'https://freesound.org/people/lauramellis/sounds/263115/',
        author: 'lauramellis',
        licence: 'CC0 1.0',
      },
      {
        title: 'Bovines - Cattle; Loud Bellow from Hereford Bull',
        url: 'https://freesound.org/people/TheKingOfGeeks360/sounds/827111/',
        author: 'TheKingOfGeeks360',
        licence: 'CC0 1.0',
      },
      {
        title: 'Voice_AdultMale_PainGrunts_09.wav',
        url: 'https://freesound.org/people/MrFossy/sounds/547209/',
        author: 'MrFossy',
        licence: 'CC0 1.0',
      },
      {
        title: 'BODY FALL - V HVY - DIRT',
        url: 'https://freesound.org/people/leonelmail/sounds/504626/',
        author: 'leonelmail',
        licence: 'CC0 1.0',
      },
      {
        title: 'Ripping a cloth',
        url: 'https://freesound.org/people/greenlinker/sounds/757519/',
        author: 'greenlinker',
        licence: 'CC0 1.0',
      },
    ],
  },
];

export const LIBRARIES: CreditGroup = {
  heading: 'The picture',
  credits: [
    {
      title: 'Three.js',
      url: 'https://threejs.org',
      author: 'three.js authors',
      licence: 'MIT',
    },
  ],
};
