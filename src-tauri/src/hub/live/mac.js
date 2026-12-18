// Static script. Only fixed bundle identifiers are addressable.
ObjC.import("AppKit")
function run(args) {
  const [target, action, input, ...skip] = args
  const value = Number(input)
  const sessions = [], denied = []
  let failed = Boolean(target)
  const players = { Music: "com.apple.Music", Spotify: "com.spotify.client", VLC: "org.videolan.vlc" }
  for (const name of Object.keys(players)) {
    if (skip.includes(name)) { denied.push(name); continue }
    const bundle = players[name]
    if (!$.NSRunningApplication.runningApplicationsWithBundleIdentifier(bundle).count) continue
    try {
      const app = Application(bundle)
      const vlc = name === "VLC", music = name === "Music"
      const read = (f, fallback = "") => { try { return f() || fallback } catch { return fallback } }
      const status = vlc ? (app.playing() ? "playing" : "paused") : app.playerState()
      const playing = status === "playing"
      if (target === name) {
        switch (action) {
          case "open": app.activate(); break
          case "play": if (!playing) app.play(); break
          case "pause": if (playing) vlc ? app.play() : app.pause(); break
          case "next": vlc ? app.next() : app.nextTrack(); break
          case "previous": vlc ? app.previous() : app.previousTrack(); break
          case "seek": if (vlc) app.currentTime = Math.floor(value/1000)
              else app.playerPosition = value/1000; break
          case "volume": app.soundVolume = value; break
          case "shuffle": if (music) app.shuffleEnabled = Boolean(value)
              else app.shuffling = Boolean(value); break
          case "repeat": if (music) app.songRepeat = ["off","one","all"][value]
              else app.repeating = Boolean(value); break
          default: throw Error("Unavailable")
        }
        failed = false
      }
      const controls = ["open",playing ? "pause" : "play","previous","next"]
      const row = { id:name,source:name,status,playing,controls }
      if (vlc) {
        row.title = read(()=>app.nameOfCurrentItem())
        row.duration = read(()=>app.durationOfCurrentItem(),0)*1000
        row.position = read(()=>app.currentTime(),0)*1000
      } else {
        const t = app.currentTrack
        row.identity = read(()=> music ? t.persistentID() : t.id())
        if (!row.identity || row.identity !== previous[name]) {
          row.title = read(()=>t.name())
          row.artist = read(()=>t.artist())
          row.album = read(()=>t.album())
          row.duration = read(()=>t.duration(),0)*(music ? 1000 : 1)
        }
        row.position = read(()=>app.playerPosition(),0)*1000
        const volume = read(()=>[app.soundVolume()])
        if(volume){row.volume=volume[0];controls.push("volume")}
        const shuffle=read(()=>[music?app.shuffleEnabled():app.shuffling()])
        if(shuffle && (music||read(()=>app.shufflingEnabled()))){row.shuffle=shuffle[0];controls.push("shuffle")}
        const repeat=read(()=>[music?app.songRepeat():app.repeating()])
        if(repeat && (music||read(()=>app.repeatingEnabled()))){
          row.repeat=music?["off","one","all"].indexOf(repeat[0]):repeat[0]?2:0
          if(row.repeat>=0) controls.push("repeat")
        }
      }
      sessions.push(row)
    } catch { denied.push(name) }
  }
  return JSON.stringify({sessions,denied,failed})
}
