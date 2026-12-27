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
    rule: g => g.season >= 1990 && g.season <= 1993 }
];
