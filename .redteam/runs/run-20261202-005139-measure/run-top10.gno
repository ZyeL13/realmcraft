package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players"

func main() {
	top, total := players.TopPlayers(0, 10)
	println(len(top), int(total))
}
