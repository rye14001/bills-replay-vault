// Collections: shelves of games shown as chips above the replays.
// Each one picks games by a rule (a function of the game) or by a hand-picked list of game dates.
window.COLLECTIONS = [
  { id: "allen-playoffs", name: "Allen in the playoffs", desc: "Every Josh Allen playoff game.",
    rule: g => g.post && g.season >= 2018 },
  { id: "snow", name: "Snow games", desc: "Bills football in the snow.",
    dates: ["1991-01-12", "2017-12-10", "2022-12-17", "2024-01-15", "2024-12-01", "2025-01-19"] },
  { id: "overtime", name: "Overtime", desc: "Every game that went to overtime.",
    rule: g => g.ot },
  { id: "nail-biters", name: "Nail-biters", desc: "Wins by 3 points or fewer.",
    rule: g => g.result === "W" && g.bills - g.them <= 3 },
  { id: "blowouts", name: "Blowouts", desc: "Wins by 28 points or more.",
    rule: g => g.result === "W" && g.bills - g.them >= 28 },
  { id: "chiefs", name: "Bills vs. Chiefs", desc: "Every Bills–Chiefs game of the Allen era.",
    rule: g => g.fr === "Kansas City Chiefs" && g.season >= 2018 },
  { id: "kelly-era", name: "The Super Bowl years", desc: "The early-'90s teams that reached four straight Super Bowls.",
    rule: g => g.season >= 1990 && g.season <= 1993 },

  // The rules below read g.x, the game facts tools/build_games.py adds from nflverse data (1999 on):
  // line (Vegas line, Bills' side: -3 = 3-point underdog), temp / wind (outdoor games), div, to (takeaways),
  // down (biggest deficit), atd / ayds (Josh Allen's total TDs and passing + rushing yards).
  { id: "comebacks", name: "Greatest comebacks", desc: "Wins after trailing by 10 points or more.",
    rule: g => g.result === "W" && ((g.x?.down ?? 0) >= 10 || g.date === "1993-01-03") },  // 1993: The Comeback, down 32 (before play-by-play data)
  { id: "classics", name: "Instant classics", desc: "The games analysts and fans rank among the best ever played.",
    dates: ["1991-01-12", "1992-09-13", "1993-01-03", "2000-01-08", "2022-01-15", "2022-01-23",
            "2022-11-13", "2024-12-15", "2025-01-19", "2025-09-07"] },
  { id: "defense", name: "Defensive masterpieces", desc: "Wins where the defense held them to 10 points or fewer, or forced 3+ turnovers.",
    rule: g => g.result === "W" && (g.them <= 10 || (g.x?.to ?? 0) >= 3) },
  { id: "shutouts", name: "Shutouts", desc: "They didn't score a point.",
    rule: g => g.them === 0 },
  { id: "upsets", name: "Upsets", desc: "Wins when Vegas had the Bills as the underdog.",
    rule: g => g.result === "W" && (g.x?.line ?? 0) < 0 },
  { id: "shootouts", name: "Shootouts", desc: "Both teams scored 30 or more.",
    rule: g => g.bills >= 30 && g.them >= 30 },
  { id: "cold", name: "Bitter cold", desc: "Kickoff at 25°F or colder.",
    rule: g => (g.x?.temp ?? 99) <= 25 },
  { id: "wind", name: "Wind games", desc: "Played in winds of 20 mph or more.",
    rule: g => (g.x?.wind ?? 0) >= 20 },
  { id: "afc-east", name: "AFC East wars", desc: "Every game against the Dolphins, Jets and Patriots.",
    rule: g => !!g.x?.div || (["Miami Dolphins", "New York Jets", "New England Patriots"].includes(g.fr) && g.type === "regular") },
  { id: "allen-best", name: "Allen's best days", desc: "Josh Allen with 4+ total touchdowns or 400+ total yards.",
    rule: g => (g.x?.atd ?? 0) >= 4 || (g.x?.ayds ?? 0) >= 400 }
];
