package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/players"

func main() {
	list, total := players.ListPlayers(0, 50)
	println(len(list), int(total))
}
