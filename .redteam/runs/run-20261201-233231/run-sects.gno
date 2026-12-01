package main

import "gno.land/r/g14ywrkae4z3uacryu0w5acwltv3u5uecdejp9g0/sects"

func main() {
	page, total := sects.ListSectsPaged(0, 1)
	println(len(page), int(total))
}
