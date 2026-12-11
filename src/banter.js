// Race radio: what each rival says on the grid, when it and the player swap
// places, and when the race ends. Every line here was written for this game by
// the NVIDIA model nvidia/nemotron-3-ultra-550b-a55b, one voice per driver, and
// kept as plain data.
//
// That is the way the model works in a game that ships to the web: the lines are
// written once, here, and the game only reads them. Nothing in the game calls the
// network, so no API key ever leaves the phone — a key inside a published page is
// a key anyone can read. To write another set, ask the model for the same shape
// and replace the lines below.

export const BANTER = {
  // Cocky and smooth: the rain is its home ground.
  Blue: {
    intro: [
      'Rain makes the track mine. Watch and learn.',
      "Rain's my element. You're just visiting.",
      'Wet asphalt separates pros from amateurs.'
    ],
    pass: [
      'Too slow for the wet, huh?',
      "Cute attempt. Dry land's more your speed.",
      "Slip up again, I'll lap you."
    ],
    passed: [
      "Lucky slide. Won't happen again.",
      'Impressive. For a moment.',
      "Fine. I'll stop toying with you."
    ],
    finish: [
      'Told you. King of the rain.',
      'Crown stays dry. Better luck next storm.',
      "Rain king doesn't share thrones."
    ]
  },

  // Loud and funny: every corner is a joke and a splash.
  Yellow: {
    intro: [
      'Monsoon special! Who needs grip anyway?',
      'Hydroplaning is just surfing with wheels!',
      'Who needs traction when you got STYLE?'
    ],
    pass: [
      'Oho! Going for a swim?',
      'Splash zone! Hope you brought a towel!',
      "Surf's up! Wipeout incoming!"
    ],
    passed: [
      'Bye bye! Try keeping up!',
      'WHOA! Rocket boosters?!',
      'Okay okay, you win this splash!'
    ],
    finish: [
      'What a race! Same time next monsoon?',
      'Wet, wild, and still smiling! Again?!',
      'Monsoon master! ...Okay maybe not.'
    ]
  },

  // Cold and technical: the race is a set of numbers.
  White: {
    intro: [
      'Coefficient of friction: 0.3. Adjust accordingly.',
      'Surface temp 12°C. Grip threshold minimal.',
      'Aqua depth 3mm. Hydroplane risk: high.'
    ],
    pass: [
      'Suboptimal line. Traction loss detected.',
      'Line deviation: 0.8m. Correcting.',
      'Traction control overridden. Manual mode.'
    ],
    passed: [
      'Calculated risk. You braked early.',
      'Your braking point: 14m earlier. Noted.',
      'Aggressive entry. Acceptable delta.'
    ],
    finish: [
      'Data logged. Performance: acceptable.',
      'Lap variance: 0.2%. Within tolerance.',
      'Telemetry saved. Wet setup optimized.'
    ]
  },

  // Quiet and menacing: it says the least and means the most.
  Black: {
    intro: [
      'Rain hides mistakes. I make none.',
      'Water hides blood. Keep driving.',
      'No witnesses in heavy rain.'
    ],
    pass: [
      "You're in my way.",
      'Move. Or get moved.',
      'Blind spot. Your last mistake.'
    ],
    passed: [
      "Don't force it.",
      'Bold. Foolish. But bold.',
      'You want front? Take it.'
    ],
    finish: [
      'Finished. Go home.',
      'Done. Disappearing now.',
      "Race over. Night's not."
    ]
  },

  // Friendly and nervous: it is here to survive the rain, not to win it.
  Green: {
    intro: [
      'Um... tires okay? Pressure feels weird.',
      'Rain makes me jittery... you okay?',
      'Think my wipers work? Yours?'
    ],
    pass: [
      "Sorry! Didn't see you there!",
      'Oh gosh, coming through! Sorry sorry!',
      "Eep! Didn't mean to cut you!"
    ],
    passed: [
      "Oh! You're fast! Wait for me!",
      'Wow fast! Be careful please!',
      "You're glowing! ...Metaphorically!"
    ],
    finish: [
      'Safe finish! Thanks for clean race!',
      'Made it! Heart still beating!',
      "Safe! Let's never do rain again..."
    ]
  }
};

/// A line for `name` for `event`, different from `last` when it can be, so a
/// rival does not say the same thing twice running, and null when a rival has
/// nothing to say at all.
export function pickLine(name, event, last) {
  const lines = BANTER[name]?.[event];
  if (!lines || lines.length === 0) return null;
  for (let i = 0; i < 8 && lines.length > 1; i++) {
    const line = lines[Math.floor(Math.random() * lines.length)];
    if (line !== last) return line;
  }
  return lines[0];
}
