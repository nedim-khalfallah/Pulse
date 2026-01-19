#pragma once

#include <cstdint>
#include <string>
#include <vector>

namespace vetraguard {

// Ethernet header (14 bytes)
struct EthernetHeader {
  uint8_t dest_mac[6];
  uint8_t src_mac[6];
  uint16_t ether_type;
};

// IPv4 header
struct Ipv4Header {
  uint8_t version_ihl;
  uint8_t tos;
  uint16_t total_length;
  uint16_t identification;
  uint16_t flags_fragment;
  uint8_t ttl;
  uint8_t protocol;
  uint16_t checksum;
  uint32_t src_ip;
  uint32_t dst_ip;
};

// TCP header
struct TcpHeader {
  uint16_t src_port;
  uint16_t dst_port;
  uint32_t seq_number;
  uint32_t ack_number;
  uint8_t data_offset_flags;
  uint8_t flags;
  uint16_t window_size;
  uint16_t checksum;
  uint16_t urgent_pointer;
};

// UDP header
struct UdpHeader {
  uint16_t src_port;
  uint16_t dst_port;
  uint16_t length;
  uint16_t checksum;
};

struct DecodedPacket {
  bool valid;
  uint64_t timestamp_ms;

  // Layer 2
  bool has_ethernet;
  EthernetHeader ethernet;

  // Layer 3
  bool has_ipv4;
  Ipv4Header ipv4;

  // Layer 4
  bool has_tcp;
  bool has_udp;
  TcpHeader tcp;
  UdpHeader udp;

  // Payload
  std::vector<uint8_t> payload;
};

class PacketDecoder {
public:
  static DecodedPacket Decode(const uint8_t *data, uint32_t length,
                              uint64_t timestamp_ms);

  static std::string IpToString(uint32_t ip);
  static std::string MacToString(const uint8_t *mac);
  static std::string TcpFlagsToString(uint8_t flags);

private:
  static bool DecodeEthernet(const uint8_t *&data, uint32_t &remaining,
                             DecodedPacket &packet);
  static bool DecodeIpv4(const uint8_t *&data, uint32_t &remaining,
                         DecodedPacket &packet);
  static bool DecodeTcp(const uint8_t *&data, uint32_t &remaining,
                        DecodedPacket &packet);
  static bool DecodeUdp(const uint8_t *&data, uint32_t &remaining,
                        DecodedPacket &packet);
};

} // namespace vetraguard
