// farmbot connects one authenticated Bedrock account to the local server.
package main

import (
	"encoding/json"
	"fmt"
	"github.com/sandertv/gophertunnel/minecraft"
	"github.com/sandertv/gophertunnel/minecraft/auth"
	"github.com/sandertv/gophertunnel/minecraft/protocol"
	"github.com/sandertv/gophertunnel/minecraft/protocol/packet"
	"golang.org/x/oauth2"
	"net/http"
	"os"
	"path/filepath"
	"strconv"
	"time"
)

func save(file string, token *oauth2.Token) error {
	tmp, err := os.CreateTemp(filepath.Dir(file), ".login-*")
	if err != nil {
		return err
	}
	defer os.Remove(tmp.Name())
	err = json.NewEncoder(tmp).Encode(token)
	closeErr := tmp.Close()
	if err != nil {
		return err
	}
	if closeErr != nil {
		return closeErr
	}
	return os.Rename(tmp.Name(), file)
}

func main() {
	if len(os.Args) != 3 {
		fmt.Println("Usage: farmbot login|PORT TOKEN_FILE")
		os.Exit(1)
	}
	file := os.Args[2]
	if os.Args[1] == "login" {
		token, err := auth.RequestLiveToken()
		if err != nil || save(file, token) != nil {
			fmt.Println("Sign-in failed")
			os.Exit(1)
		}
		fmt.Println("Account linked. Use Players to join.")
		return
	}
	port, err := strconv.ParseUint(os.Args[1], 10, 16)
	if err != nil || port == 0 {
		os.Exit(1)
	}
	address := fmt.Sprintf("http://127.0.0.1:%d", port)
	client := http.Client{Timeout: 5 * time.Second, CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse }}
	resp, err := client.Get(address + "/v1/join")
	if err != nil {
		os.Exit(3)
	}
	var info struct {
		Protocol int `json:"protocol"`
	}
	err = json.NewDecoder(resp.Body).Decode(&info)
	resp.Body.Close()
	if err != nil || resp.StatusCode != http.StatusOK {
		os.Exit(3)
	}
	if info.Protocol != protocol.CurrentProtocol {
		os.Exit(5)
	}
	if file == "--check" {
		fmt.Println("Compatible Bedrock protocol", info.Protocol)
		return
	}
	data, err := os.ReadFile(file)
	var token oauth2.Token
	if err != nil || json.Unmarshal(data, &token) != nil || token.RefreshToken == "" {
		os.Exit(2)
	}
	fresh, err := auth.RefreshTokenSourceWriter(&token, os.Stderr).Token()
	if err != nil || save(file, fresh) != nil {
		os.Exit(2)
	}
	d := minecraft.Dialer{TokenSource: oauth2.StaticTokenSource(fresh)}
	conn, err := d.DialTimeout("nethernet", address, 60*time.Second)
	if err != nil {
		os.Exit(3)
	}
	defer conn.Close()
	if conn.DoSpawnTimeout(60*time.Second) != nil {
		os.Exit(4)
	}
	fmt.Println("joined")
	idle(conn)
}

// Send stationary input and follow server position corrections. Never move to
// arbitrary coordinates, run commands, attack, or interact with the world.
func idle(conn *minecraft.Conn) {
	game := conn.GameData()
	input := packet.PlayerAuthInput{Position: game.PlayerPosition, Pitch: game.Pitch, Yaw: game.Yaw,
		InputMode: packet.InputModeTouch, InputData: protocol.NewInputFlags(packet.InputFlagCount)}
	corrections := make(chan packet.MovePlayer, 1)
	done := make(chan struct{})
	defer close(done)
	go func() {
		defer close(corrections)
		for {
			pk, err := conn.ReadPacket()
			if err != nil {
				return
			}
			if m, ok := pk.(*packet.MovePlayer); ok && m.EntityRuntimeID == game.EntityRuntimeID {
				select {
				case corrections <- *m:
				case <-done:
					return
				}
			}
		}
	}()
	timer := time.NewTicker(time.Second / 20)
	defer timer.Stop()
	for {
		select {
		case m, ok := <-corrections:
			if !ok {
				return
			}
			input.Position = m.Position
		case <-timer.C:
			input.Tick++
			if input.Tick%1200 == 0 {
				input.Yaw += 2
				if input.Yaw >= 360 {
					input.Yaw -= 360
				}
			}
			input.HeadYaw = input.Yaw
			if conn.WritePacket(&input) != nil {
				return
			}
		}
	}
}
