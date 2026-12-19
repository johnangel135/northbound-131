# Northbound 131

[Open Northbound 131](https://johnangel135.github.io/northbound-131/)

Choose a northbound stop by name or number to see upcoming trips toward downtown Seattle. The walk settings let you plan when to leave. The first visit starts at Burien Transit Center. This browser remembers your choice.

## Set a leave alert

Choose **Set a leave alert** and enter the walking time and extra minutes you need.

- **On this page** watches for up to 75 minutes. Keep this tab visible and the screen unlocked. A fresh estimate within the target time triggers one on-screen alert if the estimate still allows the walk plus 30 seconds. You can enable a chime. A stop change, reload or closed tab ends the watch. Background tabs pause updates. If the network or predictions fail, a timetable alone cannot trigger a leave alert.
- **Calendar** creates a one-time .ics file for a scheduled bus in the next 14 days. Open it in your calendar, review the reminder and save. Your calendar app controls notification delivery. The imported event stays fixed if the bus is delayed or canceled.

## Times and data

Live predictions come from [Transitous](https://transitous.org/) when available. An estimate may change during a terminal hold. This website cannot verify that the bus has started moving. The feed can move to the next trip before a coach arrives. If you are already at the stop, check Metro for a recently scheduled bus. [Data sources](https://transitous.org/sources/) include © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). This is a noncommercial project using the [Transitous API](https://transitous.org/api/).

The timetable uses Pacific time, including Metro service exceptions. The current data covers December 17, 2026 through March 26, 2027. Travel times can change. Tap **Metro live departures** to open the selected stop in [Metro Next Departures](https://tripplanner.kingcounty.gov/#/app/nextdepartures). Choose **131 Downtown Seattle** if several routes serve the stop. If Metro has changed the link, use the number below the stop name to search.

Transit scheduling, geographic, and real-time data provided by permission of King County

The timetable is derived from [King County Metro’s GTFS feed](https://kingcounty.gov/en/dept/metro/rider-tools/mobile-and-web-apps) under the transit data terms on that page. This is an independent project.

## Privacy

Your browser saves the stop number and walking preferences locally. To look up predictions, the visible page sends the selected public stop ID to Transitous, which receives normal browser request information. It never requests your GPS location. Walk times and calendar files stay on your device until you choose to import or share them. The service worker caches the app and timetable for offline use. The site has no analytics, accounts, or push registration. GitHub hosts the site under its [Pages privacy practices](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection). External links open other services.

## Local preview

Serve this folder with a local HTTP server. The site uses relative paths so it also runs under a GitHub Pages project path.

## License

The public website code is available under the [MIT License](LICENSE). The license applies to the code in this repository. Transit data and third-party services remain subject to their respective sources and terms. For questions, [open an issue](https://github.com/johnangel135/northbound-131/issues) without posting personal travel information.
